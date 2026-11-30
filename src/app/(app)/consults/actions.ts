"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { decryptOptional, encrypt, encryptJson } from "@/lib/crypto";
import { requirePermission } from "@/lib/session";
import { addConsultMessage, notifyPatientConsult, VIDEO_KINDS, VIDEO_LABELS, videoLinkFor } from "@/lib/consult/store";
import { formatDateTime, manilaToUtc } from "@/lib/time";
import { videoCallMinutes, videoClash } from "@/lib/consult/schedule";
import { dangerousDrug } from "@/lib/consult/ai";
import { confirmConsultPayment, consultFees, isSettled, notifyDoctorIfNowReady, payFirst, requestConsultPayment } from "@/lib/consult/payment";
import { can } from "@/lib/roles";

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
      reviewedById: user.id,
      doctorNoteEnc: encrypt(parsed.data.note),
      needsVisit: parsed.data.needsVisit,
      prescriptionEnc: parsed.data.rx.length ? encryptJson(parsed.data.rx) : null,
      closedAt: session.status === "EMERGENCY" ? new Date() : null,
    },
  });
  await audit({ userId: user.id, action: "APPROVE", entity: "ConsultSession", entityId: id, detail: `doctor reply sent${parsed.data.needsVisit ? ", in-clinic visit needed" : ""}${parsed.data.rx.length ? ` with e-reseta (${parsed.data.rx.length} item)` : ""}` });
  const sent = await notifyPatientConsult(id).catch((e: Error) => ({ ok: false, channel: "FAILED", error: e.message }));
  revalidatePath("/consults");
  revalidatePath(`/consults/${id}`);
  return { channel: sent.ok ? sent.channel : `hindi naipadala ang abiso (${sent.channel})` };
}

/** Doctor needs more information: her question goes to the patient and the AI chat opens again. */
export async function askPatient(id: string, formData: FormData) {
  const user = await requirePermission("consult:review");
  const question = z.string().trim().min(1).max(2000).parse(formData.get("question"));
  const session = await db.consultSession.findUnique({ where: { id } });
  if (!session || session.status !== "SUBMITTED") redirect(`/consults/${id}`);
  await addConsultMessage(id, "DOCTOR", question);
  await db.consultSession.update({ where: { id }, data: { status: "ACTIVE", submittedAt: null } });
  await audit({ userId: user.id, action: "UPDATE", entity: "ConsultSession", entityId: id, detail: "doctor asked the patient a follow-up question" });
  await notifyPatientConsult(id).catch(() => undefined);
  revalidatePath("/consults");
  redirect(`/consults/${id}`);
}

export async function closeConsult(id: string, formData: FormData) {
  const user = await requirePermission("consult:review");
  const reason = z.string().trim().max(200).parse(formData.get("reason") ?? "");
  await db.consultSession.update({ where: { id }, data: { status: "CLOSED", closedAt: new Date(), reviewedById: user.id } });
  await audit({ userId: user.id, action: "CLOSE", entity: "ConsultSession", entityId: id, detail: reason ? `closed: ${reason}` : "closed" });
  revalidatePath("/consults");
  redirect(`/consults/${id}`);
}

/**
 * Doctor schedules a video call in an open slot of the clinic schedule (or another free time she types), never on top of a
 * face-to-face appointment, a Google Calendar event, or another video call. The patient sees the date and time and a join
 * button on the konsulta page, gets a notice now, and a reminder before the call.
 */
export async function scheduleVideoCall(id: string, formData: FormData) {
  const user = await requirePermission("consult:review");
  const d = z
    .object({
      kind: z.enum(VIDEO_KINDS),
      slot: z.string().max(40).default(""),
      date: z.string().default(""),
      time: z.string().default(""),
      link: z.string().trim().max(500).default(""),
    })
    .safeParse({
      kind: formData.get("kind"),
      slot: formData.get("slot") ?? "",
      date: formData.get("date") ?? "",
      time: formData.get("time") ?? "",
      link: formData.get("link") ?? "",
    });
  if (!d.success) redirect(`/consults/${id}?video=invalid`);
  let at: Date;
  if (d.data.slot && d.data.slot !== "custom") at = new Date(d.data.slot);
  else if (/^\d{4}-\d{2}-\d{2}$/.test(d.data.date) && /^\d{2}:\d{2}$/.test(d.data.time)) at = manilaToUtc(d.data.date, d.data.time);
  else redirect(`/consults/${id}?video=invalid`);
  if (Number.isNaN(at.getTime())) redirect(`/consults/${id}?video=invalid`);
  if (at.getTime() < Date.now() - 5 * 60_000) redirect(`/consults/${id}?video=past`);
  const session = await db.consultSession.findUnique({ where: { id } });
  if (!session || !["ACTIVE", "SUBMITTED", "SENT"].includes(session.status)) redirect(`/consults/${id}`);
  const end = new Date(at.getTime() + (await videoCallMinutes()) * 60_000);
  if (await videoClash(at, end, id)) redirect(`/consults/${id}?video=taken`);
  const url = await videoLinkFor(d.data.kind, d.data.link);
  if (!url) redirect(`/consults/${id}?video=${d.data.kind === "OTHER" ? "link" : "nolink"}`);
  await db.consultSession.update({ where: { id }, data: {
      videoAt: at,
      videoEndAt: end,
      // Soon enough that the notice below is the reminder.
      videoRemindedAt: at.getTime() - Date.now() < 2 * 3_600_000 ? new Date() : null,
      videoUrlEnc: encrypt(url),
    }, });
  // Chat konsulta + video call costs more: the patient pays the difference before the call.
  await requestConsultPayment(id, "VIDEO", (await consultFees()).videoAddon);
  await audit({ userId: user.id, action: "UPDATE", entity: "ConsultSession", entityId: id, detail: `video call scheduled ${formatDateTime(at)} (${VIDEO_LABELS[d.data.kind]})` });
  const sent = await notifyPatientConsult(id, "video").catch(() => ({ ok: false, channel: "FAILED" }));
  revalidatePath(`/consults/${id}`);
  revalidatePath("/calendar");
  redirect(`/consults/${id}?video=${sent.ok ? `sent-${sent.channel}` : "notify-failed"}`);
}

export async function cancelVideoCall(id: string) {
  const user = await requirePermission("consult:review");
  const s = await db.consultSession.findUnique({ where: { id }, select: { videoAt: true } });
  await db.consultSession.update({ where: { id }, data: { videoAt: null, videoEndAt: null, videoRemindedAt: null, videoUrlEnc: null } });
  // No call, nothing to pay for it, unless the patient already sent money (then staff refund or keep it for the next call).
  await db.consultPayment.deleteMany({ where: { sessionId: id, kind: "VIDEO", status: { in: ["UNPAID", "REJECTED"] } } });
  await audit({ userId: user.id, action: "UPDATE", entity: "ConsultSession", entityId: id, detail: "video call cancelled" });
  // Tell the patient, so nobody waits on a call that will not happen.
  if (s?.videoAt && s.videoAt > new Date()) await notifyPatientConsult(id, "video-cancelled").catch(() => undefined);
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
