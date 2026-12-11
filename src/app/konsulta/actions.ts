"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { encrypt, encryptJson } from "@/lib/crypto";
import { deleteEncryptedFile, saveEncryptedFile, validateUpload } from "@/lib/files";
import { verifyBookingToken } from "@/lib/messenger/booking-link";
import { aiApiKey } from "@/lib/messenger/ai-context";
import { normalizePhMobile } from "@/lib/messenger/bot";
import { CONSULT_CONSENT_VERSION, decideConsultReply, emergencyMessage, generateConsultSummary, isConsultEmergency } from "@/lib/consult/ai";
import {
  CONSULT_COOKIE_MAX_AGE,
  splitName,
  videoLinkFor,
  type VideoKind,
  addConsultMessage,
  consultCookieName,
  consultCookieValid,
  consultCookieValue,
  consultDoctorName,
  consultOpen,
  consultProfile,
  linkConsultLead,
  loadConsultLines,
  mobileMatches,
  newConsultToken,
  notifyDoctorConsult,
  notifyDoctorVideo,
  notifyPatientConsult,
  takeConsultQuota,
} from "@/lib/consult/store";
import { parseVideoOptions, videoCallMinutes, videoClash, videoSlotDays } from "@/lib/consult/schedule";
import { consultFees, normalizeGcashRef, requestConsultPayment } from "@/lib/consult/payment";
import { campaignCodeFrom } from "@/lib/funnel";
import { campaignByCode } from "@/lib/funnel-db";

// Owner, Dec 7 2026: three steps for ad leads. Name, mobile, what they feel, chat or video (with the time picked right
// away from Doc's open slots), one consent. Then one GCash payment. The AI questions are optional, after sending.
const startSchema = z.object({
  name: z.string().trim().min(2, "Ilagay ang inyong pangalan").max(120),
  mobile: z.string().trim().min(1, "Ilagay ang mobile number"),
  concern: z.string().trim().min(3, "Ikuwento po nang maikli ang inyong nararamdaman").max(2000, "Hanggang 2,000 letra lang po"),
  choice: z.enum(["CHAT", "VIDEO"], { errorMap: () => ({ message: "Pumili po: chat lang o video call" }) }),
  videoAt: z.string().max(40).optional(),
  messengerName: z.string().trim().max(120).optional(),
  m: z.string().max(120).optional(),
  c: z.string().max(60).optional(),
  consent: z.literal("on", { errorMap: () => ({ message: "Paki-check po ang pahintulot sa ibaba" }) }),
});

async function setConsultCookie(sessionId: string) {
  (await cookies()).set(consultCookieName(sessionId), consultCookieValue(sessionId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: CONSULT_COOKIE_MAX_AGE,
    path: "/konsulta",
  });
}

export async function startConsult(formData: FormData) {
  if (!(await consultOpen())) redirect("/konsulta");
  const raw = Object.fromEntries([...formData.entries()].filter(([, v]) => typeof v === "string" && v !== ""));
  const parsed = startSchema.safeParse(raw);
  const keep = (["m", "c"] as const).map((k) => (raw[k] ? `&${k}=${encodeURIComponent(String(raw[k]))}` : "")).join("");
  const back = (msg: string) => redirect(`/konsulta?error=${encodeURIComponent(msg)}${keep}#form`);
  if (!parsed.success) back(parsed.error.issues[0].message);
  const d = parsed.data!;
  const mobile = normalizePhMobile(d.mobile);
  if (!mobile) back("Paki-check ang mobile number (hal. 0917 123 4567)");
  const { firstName, lastName } = splitName(d.name);

  // Light abuse guard: at most 3 new konsulta per mobile number per day.
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  if ((await db.consultSession.count({ where: { mobile: mobile!, createdAt: { gte: since } } })) >= 3) {
    back("Marami na pong konsulta ngayong araw mula sa numerong ito. Bukas na lang po ulit, o mag-book ng consultation sa clinic.");
  }

  // Lab or test results attached on the form (optional): checked before anything is saved.
  const uploads = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (uploads.length > 5) back("Hanggang 5 file lang po sa simula. Puwede pang magdagdag pagkatapos.");
  if (uploads.some((f) => validateUpload(f))) back("Picture (JPG, PNG, HEIC) o PDF lang po, hanggang 10 MB bawat file.");

  const conversationId = d.m ? verifyBookingToken(d.m) : null;
  const conversation = conversationId
    ? await db.conversation.findUnique({ where: { id: conversationId }, select: { leadId: true, psid: true } })
    : null;
  const emergency = isConsultEmergency(d.concern);

  // Video call: the time comes from Doc's open slots, so it is booked right away (no back-and-forth).
  let video: { at: Date; end: Date; kind: VideoKind; url: string | null } | null = null;
  if (d.choice === "VIDEO" && !emergency) {
    const at = new Date(String(d.videoAt ?? ""));
    if (Number.isNaN(at.getTime())) back("Pumili po ng oras para sa video call");
    const { minutes, days } = await videoSlotDays();
    if (!days.some((day) => day.slots.includes(at.toISOString()))) back("Pasensya na po, hindi na bakante ang oras na iyon. Pumili po ng iba.");
    // Owner, Dec 8 2026: Doc calls the patient on Messenger at the chosen time, so the patient leaves their Messenger name.
    if (!d.messengerName || d.messengerName.length < 2) back("Ilagay po ang inyong pangalan sa Messenger, para matawagan kayo ni Doc.");
    const kind: VideoKind = "MESSENGER";
    video = { at, end: new Date(at.getTime() + minutes * 60_000), kind, url: await videoLinkFor(kind) };
  }

  // Affiliate / referral link (Owner, Dec 11 2026): an unknown code is ignored, never an error for the patient.
  const campaign = await campaignByCode(campaignCodeFrom({ c: d.c }));
  const link = await linkConsultLead({ firstName, lastName, mobile: mobile!, email: null, leadId: conversation?.leadId, campaignId: campaign?.id });
  const now = new Date();
  const session = await db.consultSession.create({
    data: {
      token: newConsultToken(),
      channel: conversation ? "MESSENGER" : "WEBSITE",
      leadId: link.leadId,
      patientId: link.patientId,
      // This visit's link, else the campaign the patient first came from (a repeat konsulta still counts for the affiliate).
      campaignId: campaign?.id ?? link.campaignId,
      firstName,
      lastName,
      mobile: mobile!,
      consentVersion: CONSULT_CONSENT_VERSION,
      consentAt: now,
      status: emergency ? "EMERGENCY" : "SUBMITTED",
      emergencyAt: emergency ? now : null,
      submittedAt: emergency ? null : now,
      wantsVideo: d.choice === "VIDEO",
      ...(video
        ? {
            videoStatus: "CONFIRMED",
            videoAt: video.at,
            videoEndAt: video.end,
            videoKind: video.kind,
            videoUrlEnc: video.url ? encrypt(video.url) : null,
            messengerNameEnc: d.messengerName ? encrypt(d.messengerName) : null,
            videoRemindedAt: video.at.getTime() - now.getTime() < 2 * 3_600_000 ? now : null,
          }
        : {}),
    },
  });
  await audit({ action: "CONSENT", entity: "ConsultSession", entityId: session.id, detail: `online konsulta consent ${CONSULT_CONSENT_VERSION}` });
  await addConsultMessage(session.id, "PATIENT", d.concern);
  await setConsultCookie(session.id);
  for (const file of uploads) {
    const storageKey = await saveEncryptedFile(Buffer.from(await file.arrayBuffer()));
    const row = await db.consultFile.create({
      data: { sessionId: session.id, filenameEnc: encrypt(file.name.slice(0, 200)), mimeType: file.type, size: file.size, storageKey },
    });
    await addConsultMessage(session.id, "PATIENT", `[Nag-attach ng file para kay Doc: ${file.type.startsWith("image/") ? "larawan" : "dokumento"}]`);
    await audit({ action: "CREATE", entity: "ConsultFile", entityId: row.id, detail: "uploaded by patient with the konsulta form" });
  }

  if (emergency) {
    await addConsultMessage(session.id, "SYSTEM", emergencyMessage(await consultDoctorName()));
    await audit({ action: "EMERGENCY", entity: "ConsultSession", entityId: session.id, detail: "possible emergency in the konsulta form: patient told to go to the ER / 911" });
    await notifyDoctorConsult({ emergency: true }).catch(() => undefined);
    redirect(`/konsulta/${session.token}`);
  }

  // One GCash payment covers both: the chat fee, plus the video add-on when a call was booked.
  const fees = await consultFees();
  await requestConsultPayment(session.id, "CHAT", fees.chat);
  if (video) await requestConsultPayment(session.id, "VIDEO", fees.videoAddon);
  await audit({
    action: "SUBMIT",
    entity: "ConsultSession",
    entityId: session.id,
    detail: video ? `video call booked for ${video.at.toISOString()} (${video.kind}), sent to doctor` : "chat only, sent to doctor",
  });
  await notifyDoctorConsult().catch(() => undefined);
  if (video) await notifyPatientConsult(session.id, "video").catch(() => undefined);
  redirect(`/konsulta/${session.token}?new=1`);
}

async function sessionForPatient(token: string) {
  const session = await db.consultSession.findUnique({ where: { token } });
  if (!session) return null;
  const value = (await cookies()).get(consultCookieName(session.id))?.value;
  return consultCookieValid(session.id, value) ? session : null;
}

export async function verifyConsultMobile(token: string, formData: FormData) {
  const session = await db.consultSession.findUnique({ where: { token } });
  const typed = String(formData.get("mobile") ?? "");
  if (!session || !mobileMatches(session.mobile, typed)) {
    await audit({ action: "LOGIN_FAILED", entity: "ConsultSession", entityId: session?.id ?? null, detail: "konsulta link: wrong mobile" });
    redirect(`/konsulta/${token}?error=1`);
  }
  await setConsultCookie(session.id);
  await audit({ action: "VIEW", entity: "ConsultSession", entityId: session.id, detail: "patient opened konsulta link (mobile verified)" });
  redirect(`/konsulta/${token}`);
}

export type ChatResult = { error?: string; reply?: string; emergency?: boolean; readyForDoctor?: boolean };

export async function sendConsultMessage(token: string, text: string): Promise<ChatResult> {
  const session = await sessionForPatient(token);
  if (!session) return { error: "Expired na po ang session. I-refresh ang page." };
  // ACTIVE: the old flow (chat first). SUBMITTED: Doc's optional questions while the patient waits (Owner, Dec 7 2026).
  if (session.status !== "ACTIVE" && session.status !== "SUBMITTED") return { error: "Naipadala na po ito kay Doc." };
  const msg = z.string().trim().min(1).max(2000).safeParse(text);
  if (!msg.success) return { error: "Mag-type po ng mensahe (hanggang 2,000 letra)." };
  const count = await db.consultMessage.count({ where: { sessionId: session.id, sender: "PATIENT" } });
  if (count >= 60) return { error: "Mahaba na po ang usapan. Salamat po, babasahin na ito ni Doc." };
  await addConsultMessage(session.id, "PATIENT", msg.data);
  return aiTurn(session, msg.data);
}

/** The first of Doc's optional questions, right after the form: the AI answers the concern the patient typed. */
export async function askFirstQuestion(token: string): Promise<ChatResult> {
  const session = await sessionForPatient(token);
  if (!session || session.status !== "SUBMITTED") return {};
  const history = await loadConsultLines(session.id);
  const last = history[history.length - 1];
  if (!last || last.from !== "patient" || history.some((l) => l.from === "ai")) return {};
  return aiTurn(session, last.text);
}

/** One AI turn. No AI (no key, no credits, over the daily cap, any error) = a calm line, and the konsulta still goes to Doc. */
async function aiTurn(session: NonNullable<Awaited<ReturnType<typeof sessionForPatient>>>, text: string): Promise<ChatResult> {
  const optional = session.status === "SUBMITTED";
  const apiKey = await aiApiKey();
  const profile = await consultProfile(session);
  const history = await loadConsultLines(session.id);
  const quota = apiKey ? await takeConsultQuota() : false;
  const decision = await decideConsultReply(
    { text, profile, history, apiKey: apiKey ?? "" },
    // No key or over the daily cap: same safe path as an AI failure.
    quota ? undefined : async () => null,
  );

  if (decision.kind === "emergency") {
    await addConsultMessage(session.id, "SYSTEM", decision.reply);
    await db.consultSession.update({ where: { id: session.id }, data: { status: "EMERGENCY", emergencyAt: new Date(), ...(optional ? { newInfoAt: new Date() } : {}) } });
    await audit({ action: "EMERGENCY", entity: "ConsultSession", entityId: session.id, detail: "possible emergency: patient told to go to the ER / 911" });
    await notifyDoctorConsult({ emergency: true }).catch(() => undefined);
    return { reply: decision.reply, emergency: true };
  }
  if (optional && decision.kind === "failed") {
    // Not the same canned question again and again: the patient is told it is already with Doc.
    const reply = `Salamat po. Naipadala na po ito kay ${profile.doctorName}, at babasahin niya kasama ng inyong kuwento. Wala na po kayong kailangang gawin dito.`;
    await addConsultMessage(session.id, "AI", reply);
    await db.consultSession.update({ where: { id: session.id }, data: { newInfoAt: new Date() } });
    return { reply, readyForDoctor: true };
  }
  await addConsultMessage(session.id, "AI", decision.reply);
  const ready = decision.kind === "reply" && decision.readyForDoctor;
  if (optional) {
    await db.consultSession.update({ where: { id: session.id }, data: { newInfoAt: new Date() } });
    // Enough answers: refresh Doc's summary so she sees the interview at a glance.
    if (ready && apiKey && (await takeConsultQuota())) {
      const summary = await generateConsultSummary({ profile, history: await loadConsultLines(session.id), apiKey });
      if (summary) {
        await db.consultSession.update({
          where: { id: session.id },
          data: { summaryEnc: encryptJson(summary), draftNoteEnc: summary.draftMessageToPatient ? encrypt(summary.draftMessageToPatient) : null },
        });
      }
    }
  }
  return { reply: decision.reply, readyForDoctor: ready };
}

export async function submitConsultToDoctor(token: string, choice: "CHAT" | "VIDEO" = "CHAT"): Promise<{ error?: string }> {
  const session = await sessionForPatient(token);
  if (!session) return { error: "Expired na po ang session. I-refresh ang page." };
  if (session.status !== "ACTIVE") return {};
  if (choice !== "CHAT" && choice !== "VIDEO") return { error: "Pumili po: chat lang o may video call." };
  const history = await loadConsultLines(session.id);
  if (!history.some((l) => l.from === "patient")) return { error: "Ikuwento muna po ang inyong concern." };
  const apiKey = await aiApiKey();
  // The summary is for the doctor; without it she still sees the full chat.
  const summary = apiKey && (await takeConsultQuota()) ? await generateConsultSummary({ profile: await consultProfile(session), history, apiKey }) : null;
  await db.consultSession.update({
    where: { id: session.id },
    data: {
      status: "SUBMITTED",
      submittedAt: new Date(),
      wantsVideo: choice === "VIDEO",
      summaryEnc: summary ? encryptJson(summary) : null,
      draftNoteEnc: summary?.draftMessageToPatient ? encrypt(summary.draftMessageToPatient) : null,
    },
  });
  // Video call chosen: the video add-on is asked together with the chat fee, so one GCash payment covers both.
  if (choice === "VIDEO") await requestConsultPayment(session.id, "VIDEO", (await consultFees()).videoAddon);
  await audit({ action: "SUBMIT", entity: "ConsultSession", entityId: session.id, detail: `${choice === "VIDEO" ? "video call" : "chat only"}, sent to doctor ${summary ? "with AI summary" : "(no AI summary)"}` });
  await notifyDoctorConsult().catch(() => undefined);
  return {};
}

/**
 * After sending it to Doc, the patient can still add what they forgot (text and/or a file) until Doc closes the konsulta.
 * No AI reply: it goes straight to Doc, and the konsulta shows up for her as having new information.
 */
export async function addConsultInfo(token: string, formData: FormData) {
  const session = await sessionForPatient(token);
  if (!session) redirect(`/konsulta/${token}`);
  if (session.status !== "SUBMITTED" && session.status !== "SENT") redirect(`/konsulta/${token}`);
  const text = z.string().trim().max(2000).safeParse(formData.get("text") ?? "");
  if (!text.success) redirect(`/konsulta/${token}?add=long`);
  const file = formData.get("file");
  const hasFile = file instanceof File && file.size > 0;
  if (!text.data && !hasFile) redirect(`/konsulta/${token}?add=empty`);
  if ((await db.consultMessage.count({ where: { sessionId: session.id, sender: "PATIENT" } })) >= 100) redirect(`/konsulta/${token}?add=limit`);

  if (hasFile) {
    const problem = validateUpload(file);
    if (problem) redirect(`/konsulta/${token}?add=file`);
    if ((await db.consultFile.count({ where: { sessionId: session.id } })) >= 15) redirect(`/konsulta/${token}?add=files`);
    const storageKey = await saveEncryptedFile(Buffer.from(await file.arrayBuffer()));
    const row = await db.consultFile.create({
      data: { sessionId: session.id, filenameEnc: encrypt(file.name.slice(0, 200)), mimeType: file.type, size: file.size, storageKey },
    });
    await addConsultMessage(session.id, "PATIENT", `[Dagdag na file para kay Doc: ${file.type.startsWith("image/") ? "larawan" : "dokumento"}]`);
    await audit({ action: "CREATE", entity: "ConsultFile", entityId: row.id, detail: "added by patient after sending to the doctor" });
  }
  if (text.data) await addConsultMessage(session.id, "PATIENT", text.data);

  if (text.data && isConsultEmergency(text.data)) {
    await addConsultMessage(session.id, "SYSTEM", emergencyMessage(await consultDoctorName()));
    await db.consultSession.update({ where: { id: session.id }, data: { status: "EMERGENCY", emergencyAt: new Date(), newInfoAt: new Date() } });
    await audit({ action: "EMERGENCY", entity: "ConsultSession", entityId: session.id, detail: "possible emergency in information added after sending: patient told to go to the ER / 911" });
    await notifyDoctorConsult({ emergency: true }).catch(() => undefined);
    redirect(`/konsulta/${token}`);
  }
  await db.consultSession.update({ where: { id: session.id }, data: { newInfoAt: new Date() } });
  await audit({ action: "UPDATE", entity: "ConsultSession", entityId: session.id, detail: "patient added information after sending to the doctor" });
  // Doc asks follow-up questions while the konsulta is with her (SUBMITTED) too: tell her the patient answered.
  await notifyDoctorConsult().catch(() => undefined);
  redirect(`/konsulta/${token}?add=ok`);
}

export async function uploadConsultFile(token: string, formData: FormData): Promise<{ error?: string; name?: string }> {
  const session = await sessionForPatient(token);
  if (!session) return { error: "Expired na po ang session. I-refresh ang page." };
  if (session.status !== "ACTIVE" && session.status !== "SUBMITTED") return { error: "Naipadala na po ito kay Doc." };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Pumili po ng file." };
  const problem = validateUpload(file);
  if (problem) return { error: problem };
  if ((await db.consultFile.count({ where: { sessionId: session.id } })) >= 10) return { error: "Hanggang 10 files lang po." };
  const storageKey = await saveEncryptedFile(Buffer.from(await file.arrayBuffer()));
  const row = await db.consultFile.create({
    data: { sessionId: session.id, filenameEnc: encrypt(file.name.slice(0, 200)), mimeType: file.type, size: file.size, storageKey },
  });
  // The AI never sees the file itself, only that one was attached; the doctor opens it.
  await addConsultMessage(session.id, "PATIENT", `[Nag-attach ng file para kay Doc: ${file.type.startsWith("image/") ? "larawan" : "dokumento"}]`);
  if (session.status === "SUBMITTED") await db.consultSession.update({ where: { id: session.id }, data: { newInfoAt: new Date() } });
  await audit({ action: "CREATE", entity: "ConsultFile", entityId: row.id, detail: "uploaded by patient" });
  return { name: file.name };
}

/**
 * The patient paid through GCash: they send the reference no. and, if they can, a screenshot. One GCash transfer can cover
 * everything still due (chat fee and video add-on together). Staff confirm it against the clinic's GCash.
 */
export async function submitConsultPayment(token: string, formData: FormData) {
  const back = (q: string) => redirect(`/konsulta/${token}?pay=${q}#bayad`);
  const session = await sessionForPatient(token);
  if (!session || session.status === "CLOSED") redirect(`/konsulta/${token}`);
  const all = await db.consultPayment.findMany({ where: { sessionId: session.id } });
  const unpaid = all.filter((p) => p.status === "UNPAID" || p.status === "REJECTED");
  const targets = unpaid.length ? unpaid : all.filter((p) => p.status === "PENDING"); // correcting a reference no. already sent
  if (!targets.length) back("done");
  // Owner, Dec 7 2026: the screenshot is enough. The reference no. is only needed when there is no screenshot.
  const typedRef = String(formData.get("reference") ?? "").trim();
  const reference = typedRef ? normalizeGcashRef(typedRef) : null;
  if (typedRef && !reference) back("ref");
  const file = formData.get("proof");
  let proof: { bytes: Buffer; mime: string } | null = null;
  if (file instanceof File && file.size > 0) {
    if ((!file.type.startsWith("image/") && file.type !== "application/pdf") || validateUpload(file)) back("file");
    proof = { bytes: Buffer.from(await file.arrayBuffer()), mime: file.type };
  }
  if (!reference && !proof) back("ref");
  for (const p of targets) {
    // Each payment keeps its own encrypted copy, so confirming or erasing one never touches the other.
    const proofKey = proof ? await saveEncryptedFile(proof.bytes) : null;
    await db.consultPayment.update({
      where: { id: p.id },
      data: { status: "PENDING", reference, submittedAt: new Date(), rejectReason: null, proofKey, proofMime: proof?.mime ?? null },
    });
    if (p.proofKey) await deleteEncryptedFile(p.proofKey).catch(() => undefined);
    await audit({ action: "SUBMIT", entity: "ConsultPayment", entityId: p.id, detail: `patient sent GCash ref${proof ? " + screenshot" : ""}` });
  }
  back("sent");
}

/**
 * Owner, Dec 6 2026: a patient who sent a chat-only konsulta can still switch to a video call, until Doc closes it. The
 * video add-on is asked for (GCash), Doc is told, and she offers times as usual; the patient picks one on this page.
 */
export async function requestVideoUpgrade(token: string) {
  const session = await sessionForPatient(token);
  if (!session || (session.status !== "SUBMITTED" && session.status !== "SENT") || session.wantsVideo || session.videoStatus) {
    redirect(`/konsulta/${token}#video`);
  }
  await db.consultSession.update({ where: { id: session.id }, data: { wantsVideo: true } });
  await requestConsultPayment(session.id, "VIDEO", (await consultFees()).videoAddon);
  await audit({ action: "UPDATE", entity: "ConsultSession", entityId: session.id, detail: "patient switched from chat only to a video call" });
  await notifyDoctorVideo(session.id, "upgrade");
  redirect(`/konsulta/${token}?video=upgrade#video`);
}

/**
 * The patient agrees to one of the times Doc offered: now both agreed, so the call is booked (and the video call fee is
 * asked for). The time is checked again, in case something was booked on top of it.
 */
export async function pickVideoTime(token: string, formData: FormData) {
  const session = await sessionForPatient(token);
  if (!session || session.videoStatus !== "PROPOSED") redirect(`/konsulta/${token}#video`);
  const picked = parseVideoOptions(session.videoOptions).find((d) => d.toISOString() === String(formData.get("time") ?? ""));
  if (!picked || picked.getTime() < Date.now()) redirect(`/konsulta/${token}?video=gone#video`);
  const end = new Date(picked.getTime() + (await videoCallMinutes()) * 60_000);
  if (await videoClash(picked, end, session.id)) redirect(`/konsulta/${token}?video=gone#video`);
  const soon = picked.getTime() - Date.now() < 2 * 3_600_000;
  await db.consultSession.update({
    where: { id: session.id },
    data: { videoStatus: "CONFIRMED", videoAt: picked, videoEndAt: end, videoOptions: null, videoNoteEnc: null, videoRemindedAt: soon ? new Date() : null },
  });
  await requestConsultPayment(session.id, "VIDEO", (await consultFees()).videoAddon);
  await audit({ action: "UPDATE", entity: "ConsultSession", entityId: session.id, detail: "patient agreed to a video call time" });
  await notifyPatientConsult(session.id, "video").catch(() => undefined);
  await notifyDoctorVideo(session.id, "picked");
  redirect(`/konsulta/${token}?video=ok#video`);
}

/** None of Doc's times work: the patient says when they can, the held times are released, and Doc offers new ones. */
export async function askOtherVideoTime(token: string, formData: FormData) {
  const session = await sessionForPatient(token);
  if (!session || session.videoStatus !== "PROPOSED") redirect(`/konsulta/${token}#video`);
  const note = z.string().trim().min(1).max(500).safeParse(formData.get("note"));
  if (!note.success) redirect(`/konsulta/${token}?video=note#video`);
  await db.consultSession.update({ where: { id: session.id }, data: { videoStatus: "DECLINED", videoOptions: null, videoNoteEnc: encrypt(note.data) } });
  await audit({ action: "UPDATE", entity: "ConsultSession", entityId: session.id, detail: "patient asked for another video call time" });
  await notifyDoctorVideo(session.id, "other-time");
  redirect(`/konsulta/${token}?video=asked#video`);
}
