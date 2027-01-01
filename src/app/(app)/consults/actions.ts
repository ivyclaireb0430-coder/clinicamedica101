"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { decryptOptional, encrypt, encryptJson } from "@/lib/crypto";
import { requirePermission } from "@/lib/session";
import { addConsultMessage, canMessengerCall, notifyPatientConsult, VIDEO_KINDS, VIDEO_LABELS, videoLinkFor } from "@/lib/consult/store";
import { formatDateTime, manilaToUtc, todayManila } from "@/lib/time";
import { videoCallMinutes, videoClash } from "@/lib/consult/schedule";
import { dangerousDrug } from "@/lib/consult/ai";
import { confirmConsultPayment, consultFees, isSettled, notifyDoctorIfNowReady, payFirst, requestConsultPayment } from "@/lib/consult/payment";
import { can } from "@/lib/roles";
import { saveEncryptedFile, validateUpload } from "@/lib/files";
import { ensureConsultChart } from "@/lib/consult/chart";

const rxSchema = z.array(
  z.object({
    drug: z.string().trim().min(1).max(160),
    form: z.string().trim().max(120).default(""),
    sig: z.string().trim().min(1).max(300),
    qty: z.string().trim().max(40).default(""),
  }),
).max(12);

const replySchema = z.object({ note: z.string().trim().min(1, "Isulat ang mensahe ninyo sa pasyente.").max(6000), rx: rxSchema, needsVisit: z.boolean().default(false) });

export async function approveConsult(id: string, input: { note: string; rx: unknown; needsVisit?: boolean }): Promise<{ error?: string; channel?: string }> {
  const user = await requirePermission("consult:review");
  const parsed = replySchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message || "Paki-check ang reseta: kailangan ang gamot at Sig." };
  const bad = dangerousDrug(parsed.data.rx);
  if (bad) return { error: `Hindi puwede ang ${bad} sa online konsulta (dangerous drug, kailangan ng S2 yellow form). Ipa-clinic visit ang pasyente.` };
  const session = await db.consultSession.findUnique({ where: { id } });
  if (!session || !["SUBMITTED", "EMERGENCY"].includes(session.status)) return { error: "Hindi na ito naghihintay ng review." };
  if (session.status !== "EMERGENCY" && (await payFirst())) {
    const chat = await db.consultPayment.findUnique({ where: { sessionId_kind: { sessionId: id, kind: "CHAT" } } });
    if (!isSettled(chat)) return { error: "Hindi pa kumpirmado ang bayad sa GCash. I-confirm muna ang bayad (o gawing libre) bago ipadala ang sagot." };
  }
  await db.consultSession.update({
    where: { id },
    data: {
      status: "SENT",
      sentAt: new Date(),
      newInfoAt: null,
      reviewedById: user.id,
      doctorNoteEnc: encrypt(parsed.data.note),
      needsVisit: parsed.data.needsVisit,
      prescriptionEnc: parsed.data.rx.length ? encryptJson(parsed.data.rx) : null,
      closedAt: session.status === "EMERGENCY" ? new Date() : null,
    },
  });
  await audit({ userId: user.id, action: "APPROVE", entity: "ConsultSession", entityId: id, detail: `doctor reply sent${parsed.data.needsVisit ? ", in-clinic visit needed" : ""}${parsed.data.rx.length ? ` with e-reseta (${parsed.data.rx.length} item)` : ""}` });
  // The answer goes in the patient's chart (Jan 1 2027); a failure here never blocks the reply.
  await ensureConsultChart(id, user.id).catch(() => null);
  const sent = await notifyPatientConsult(id).catch((e: Error) => ({ ok: false, channel: "FAILED", error: e.message }));
  revalidatePath("/consults");
  revalidatePath(`/consults/${id}`);
  return { channel: sent.ok ? sent.channel : `hindi naipadala ang abiso (${sent.channel})` };
}

/** Doctor needs more information: her question goes to the patient and the AI chat opens again. */
export async function askPatient(id: string, formData: FormData) {
  const user = await requirePermission("consult:review");
  const question = z.string().trim().min(1).max(2000).safeParse(formData.get("question"));
  const session = await db.consultSession.findUnique({ where: { id } });
  if (!question.success || !session || session.status !== "SUBMITTED") redirect(`/consults/${id}`);
  // Owner, Dec 8 2026: Doc herself takes the history. The konsulta stays with her (SUBMITTED); the patient answers on their page, as many rounds as needed.
  await addConsultMessage(id, "DOCTOR", question.data);
  await db.consultSession.update({ where: { id }, data: { newInfoAt: null } });
  await audit({ userId: user.id, action: "UPDATE", entity: "ConsultSession", entityId: id, detail: "doctor asked the patient a follow-up question" });
  const sent = await notifyPatientConsult(id, "question").then((r) => r.ok, () => false);
  revalidatePath("/consults");
  redirect(`/consults/${id}?ask=${sent ? "sent" : "nonotice"}#tanong`);
}

/** After her answer, Doc replies to what the patient added. The konsulta stays open until she closes it. */
export async function sendFollowUp(id: string, formData: FormData) {
  const user = await requirePermission("consult:review");
  const text = z.string().trim().min(1).max(4000).safeParse(formData.get("text"));
  const session = await db.consultSession.findUnique({ where: { id } });
  if (!text.success || !session || session.status !== "SENT") redirect(`/consults/${id}`);
  await addConsultMessage(id, "DOCTOR", text.data);
  await db.consultSession.update({ where: { id }, data: { newInfoAt: null } });
  await audit({ userId: user.id, action: "UPDATE", entity: "ConsultSession", entityId: id, detail: "doctor sent a follow-up message" });
  await notifyPatientConsult(id).catch(() => undefined);
  revalidatePath("/consults");
  redirect(`/consults/${id}?followup=sent`);
}

/** Doc read what the patient added and has nothing to say: it leaves the follow-up list. */
export async function markInfoSeen(id: string) {
  const user = await requirePermission("consult:review");
  await db.consultSession.update({ where: { id }, data: { newInfoAt: null } });
  await audit({ userId: user.id, action: "UPDATE", entity: "ConsultSession", entityId: id, detail: "doctor read the information the patient added" });
  revalidatePath("/consults");
  redirect(`/consults/${id}`);
}

export async function closeConsult(id: string, formData: FormData) {
  const user = await requirePermission("consult:review");
  const reason = z.string().trim().max(200).parse(formData.get("reason") ?? "");
  await db.consultSession.update({ where: { id }, data: { status: "CLOSED", closedAt: new Date(), reviewedById: user.id, newInfoAt: null } });
  await audit({ userId: user.id, action: "CLOSE", entity: "ConsultSession", entityId: id, detail: reason ? `closed: ${reason}` : "closed" });
  revalidatePath("/consults");
  redirect(`/consults/${id}`);
}

/**
 * Doc offers up to 3 times for a video call, from open slots of the clinic schedule (or another free time she types).
 * Nothing is booked yet: both have to agree, so the patient picks one of the times (or asks for another) on the konsulta
 * page. The offered times are held on the calendar meanwhile, so no face-to-face patient is booked on top of them.
 */
export async function proposeVideoCall(id: string, formData: FormData) {
  const user = await requirePermission("consult:review");
  const d = z
    .object({
      kind: z.enum(VIDEO_KINDS),
      slots: z.array(z.string().max(40)).max(3),
      date: z.string().default(""),
      time: z.string().default(""),
      link: z.string().trim().max(500).default(""),
    })
    .safeParse({
      kind: formData.get("kind"),
      slots: ["slot1", "slot2", "slot3"].map((k) => String(formData.get(k) ?? "")),
      date: formData.get("date") ?? "",
      time: formData.get("time") ?? "",
      link: formData.get("link") ?? "",
    });
  if (!d.success) redirect(`/consults/${id}?video=invalid`);
  const times: Date[] = [];
  for (const v of d.data.slots) {
    if (!v) continue;
    let at: Date;
    if (v !== "custom") at = new Date(v);
    else if (/^\d{4}-\d{2}-\d{2}$/.test(d.data.date) && /^\d{2}:\d{2}$/.test(d.data.time)) at = manilaToUtc(d.data.date, d.data.time);
    else redirect(`/consults/${id}?video=invalid`);
    if (Number.isNaN(at.getTime())) redirect(`/consults/${id}?video=invalid`);
    if (!times.some((t) => t.getTime() === at.getTime())) times.push(at);
  }
  if (!times.length) redirect(`/consults/${id}?video=invalid`);
  if (times.some((t) => t.getTime() < Date.now() + 5 * 60_000)) redirect(`/consults/${id}?video=past`);
  const session = await db.consultSession.findUnique({ where: { id } });
  if (!session || !["ACTIVE", "SUBMITTED", "SENT"].includes(session.status)) redirect(`/consults/${id}`);
  const minutes = await videoCallMinutes();
  times.sort((a, b) => a.getTime() - b.getTime());
  for (let i = 0; i < times.length; i++) {
    const end = new Date(times[i].getTime() + minutes * 60_000);
    if (i > 0 && times[i].getTime() < times[i - 1].getTime() + minutes * 60_000) redirect(`/consults/${id}?video=overlap`);
    if (await videoClash(times[i], end, id)) redirect(`/consults/${id}?video=taken`);
  }
  const messenger = d.data.kind === "MESSENGER";
  if (messenger) {
    // Meta lets the Page call only people who chat with it, so the patient needs a Messenger conversation.
    const lead = session.leadId ? await db.lead.findUnique({ where: { id: session.leadId }, select: { conversation: { select: { psid: true } } } }) : null;
    if (!canMessengerCall(lead?.conversation)) redirect(`/consults/${id}?video=nomessenger`);
  }
  // Messenger has no room link: the Page's m.me link (if the Page username is set) goes to the patient instead.
  const url = await videoLinkFor(d.data.kind, d.data.link);
  if (!url && !messenger) redirect(`/consults/${id}?video=${d.data.kind === "OTHER" ? "link" : "nolink"}`);
  await db.consultSession.update({
    where: { id },
    data: {
      videoStatus: "PROPOSED",
      videoOptions: JSON.stringify(times.map((t) => t.toISOString())),
      videoProposedAt: new Date(),
      videoNoteEnc: null,
      videoAt: null,
      videoEndAt: null,
      videoRemindedAt: null,
      videoUrlEnc: url ? encrypt(url) : null,
      videoKind: d.data.kind,
    },
  });
  await audit({
    userId: user.id,
    action: "UPDATE",
    entity: "ConsultSession",
    entityId: id,
    detail: `video call offered: ${times.map((t) => formatDateTime(t)).join(" / ")} (${VIDEO_LABELS[d.data.kind]})`,
  });
  const sent = await notifyPatientConsult(id, "video-proposed").catch(() => ({ ok: false, channel: "FAILED" }));
  revalidatePath(`/consults/${id}`);
  revalidatePath("/calendar");
  redirect(`/consults/${id}?video=${sent.ok ? `sent-${sent.channel}` : "notify-failed"}`);
}

export async function cancelVideoCall(id: string) {
  const user = await requirePermission("consult:review");
  const s = await db.consultSession.findUnique({ where: { id }, select: { videoAt: true, videoStatus: true } });
  await db.consultSession.update({
    where: { id },
    data: { videoStatus: null, videoOptions: null, videoProposedAt: null, videoNoteEnc: null, videoAt: null, videoEndAt: null, videoRemindedAt: null, videoUrlEnc: null, videoKind: null },
  });
  // No call, nothing to pay for it, unless the patient already sent money (then staff refund or keep it for the next call).
  await db.consultPayment.deleteMany({ where: { sessionId: id, kind: "VIDEO", status: { in: ["UNPAID", "REJECTED"] } } });
  await audit({ userId: user.id, action: "UPDATE", entity: "ConsultSession", entityId: id, detail: "video call cancelled" });
  // Tell the patient, so nobody waits on a call that will not happen.
  if (s?.videoStatus === "PROPOSED" || (s?.videoAt && s.videoAt > new Date())) await notifyPatientConsult(id, "video-cancelled").catch(() => undefined);
  revalidatePath(`/consults/${id}`);
  revalidatePath("/calendar");
  redirect(`/consults/${id}`);
}

/** Text for "learn from my edit" in the trainer: the AI's draft vs what the doctor sent, names removed. */
export async function editLessonStart(id: string): Promise<{ text?: string; error?: string }> {
  await requirePermission("consult:train");
  const s = await db.consultSession.findUnique({ where: { id } });
  const draft = decryptOptional(s?.draftNoteEnc);
  const final = decryptOptional(s?.doctorNoteEnc);
  if (!s || !draft || !final) return { error: "Walang draft o final na sagot para ikumpara." };
  const { editLessonStarter } = await import("@/lib/consult/trainer");
  return { text: editLessonStarter(draft, final, [s.firstName, s.lastName ?? ""]) };
}

function backTo(formData: FormData): string {
  const b = String(formData.get("back") ?? "");
  return /^\/(consults|billing)(\/[\w-]*)*(\?[\w=&-]*)?$/.test(b) ? b : "/billing/konsulta";
}

/** Staff checked the clinic's GCash: the money is in. */
export async function confirmPayment(paymentId: string, formData: FormData) {
  const user = await requirePermission("billing:write");
  await confirmConsultPayment(paymentId, user.id);
  revalidatePath("/consults");
  revalidatePath("/billing/konsulta");
  redirect(backTo(formData));
}

/** Not in the GCash, or the amount is wrong: the patient sees the reason and can send the right reference no. */
export async function rejectPayment(paymentId: string, formData: FormData) {
  const user = await requirePermission("billing:write");
  const reason = z.string().trim().max(200).parse(formData.get("reason") ?? "") || "Hindi makita ang bayad sa GCash ng clinic.";
  const p = await db.consultPayment.findUniqueOrThrow({ where: { id: paymentId } });
  if (p.status !== "CONFIRMED") {
    await db.consultPayment.update({ where: { id: paymentId }, data: { status: "REJECTED", rejectReason: reason, reviewedAt: new Date(), reviewedById: user.id } });
    await audit({ userId: user.id, action: "UPDATE", entity: "ConsultPayment", entityId: paymentId, detail: `GCash payment not found: ${reason}` });
  }
  revalidatePath("/consults");
  revalidatePath("/billing/konsulta");
  redirect(backTo(formData));
}

/** Doc or the owner decides this konsulta is free (e.g. a returning patient or a quick follow-up). */
export async function waivePayment(paymentId: string, formData: FormData) {
  const user = await requirePermission("billing:write");
  if (!can(user.role, "consult:review")) redirect("/billing/konsulta");
  const p = await db.consultPayment.findUniqueOrThrow({ where: { id: paymentId } });
  if (p.status !== "CONFIRMED") {
    await db.consultPayment.update({ where: { id: paymentId }, data: { status: "WAIVED", reviewedAt: new Date(), reviewedById: user.id } });
    await audit({ userId: user.id, action: "UPDATE", entity: "ConsultPayment", entityId: paymentId, detail: `fee ₱${p.amountPhp} waived` });
    await notifyDoctorIfNowReady(p.sessionId);
  }
  revalidatePath("/consults");
  redirect(backTo(formData));
}

/**
 * Owner, Dec 8 2026: one button for Doc to upload her reseta (a photo or PDF), for patients to download on their konsulta
 * page. Not answered yet: it is sent as her answer (with her short message, or a default one). Already answered: it is
 * added, and the patient is told.
 */
export async function uploadReseta(id: string, formData: FormData) {
  const user = await requirePermission("consult:review");
  const back = (q: string) => redirect(`/consults/${id}?reseta=${q}#reseta`);
  const session = await db.consultSession.findUnique({ where: { id } });
  if (!session || !["SUBMITTED", "SENT"].includes(session.status)) back("closed");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) back("nofile");
  const f = file as File;
  if ((!f.type.startsWith("image/") && f.type !== "application/pdf") || validateUpload(f)) back("type");
  if (session!.status === "SUBMITTED" && (await payFirst())) {
    const chat = await db.consultPayment.findUnique({ where: { sessionId_kind: { sessionId: id, kind: "CHAT" } } });
    if (!isSettled(chat)) back("unpaid");
  }
  const note = z.string().trim().max(2000).catch("").parse(formData.get("note") ?? "");
  const storageKey = await saveEncryptedFile(Buffer.from(await f.arrayBuffer()));
  const row = await db.consultFile.create({
    data: { sessionId: id, filenameEnc: encrypt(f.name.slice(0, 200) || "reseta"), mimeType: f.type, size: f.size, storageKey, byDoctor: true },
  });
  await audit({ userId: user.id, action: "CREATE", entity: "ConsultFile", entityId: row.id, detail: "doctor uploaded a reseta" });
  if (session!.status === "SUBMITTED") {
    await db.consultSession.update({
      where: { id },
      data: {
        status: "SENT",
        sentAt: new Date(),
        newInfoAt: null,
        reviewedById: user.id,
        doctorNoteEnc: encrypt(note || "Narito po ang inyong reseta. I-download lang po sa ibaba. Kung may tanong, mag-message lang po dito o sa clinic."),
      },
    });
    await audit({ userId: user.id, action: "APPROVE", entity: "ConsultSession", entityId: id, detail: "doctor reply sent with an uploaded reseta" });
    await ensureConsultChart(id, user.id).catch(() => null);
  } else {
    await addConsultMessage(id, "DOCTOR", note || "Nag-upload po ako ng inyong reseta. I-download lang po sa inyong konsulta page.");
    await db.consultSession.update({ where: { id }, data: { newInfoAt: null } });
  }
  const sent = await notifyPatientConsult(id).catch(() => ({ ok: false }));
  revalidatePath("/consults");
  back(sent.ok ? "sent" : "nonotice");
}

/** "Gumawa ng chart" on a konsulta (Jan 1 2027): makes the patient record from the konsulta and opens its chart. */
export async function openConsultChart(id: string) {
  const user = await requirePermission("consult:review");
  const patientId = await ensureConsultChart(id, user.id);
  if (!patientId) redirect(`/consults/${id}`);
  const s = await db.consultSession.findUnique({ where: { id }, select: { sentAt: true, createdAt: true } });
  const day = todayManila(s?.sentAt ?? s?.createdAt ?? new Date());
  redirect(`/patients/${patientId}?tab=chart&day=${day}#day-${day}`);
}
