import { db } from "../db";
import { audit } from "../audit";
import { decrypt, encrypt } from "../crypto";
import { saveEncryptedFile, validateUpload } from "../files";
import { getSetting } from "../settings";
import { formatDateTime } from "../time";
import type { OutMessage } from "../messenger/meta";
import { CONSULT_CONSENT_VERSION, emergencyMessage, isConsultEmergency } from "./ai";
import { consultFees, gcashDetails, isSettled, requestConsultPayment } from "./payment";
import { parseVideoOptions, replyClockStart, replyDueFrom, replyTiming, videoCallMinutes, videoClash, videoSlotDays } from "./schedule";
import {
  addConsultMessage,
  consultDoctorName,
  consultOpen,
  consultUrl,
  linkConsultLead,
  newConsultToken,
  notifyDoctorConsult,
  pageMessengerUrl,
  readPrescription,
  splitName,
  videoLinkFor,
} from "./store";
import { startKonsulta, stepKonsulta, timeLabel, type KonsultaCtx, type KonsultaDeps, type KonsultaInput, type KonsultaState } from "./messenger-flow";

/** This chat's konsulta in progress is this one (the patient's chat already holds it). */
export function chatHoldsSession(stored: string | null | undefined, sessionId: string): boolean {
  const s = parseKonsultaState(stored);
  return s?.step === "OPEN" && s.sessionId === sessionId;
}

/** The online konsulta runs inside Messenger (Owner, Dec 18 2026), unless the owner switched back to the /konsulta link. */
export async function konsultaInMessenger(): Promise<boolean> {
  return (await consultOpen().catch(() => false)) && (await getSetting("consultInMessenger")) !== "0";
}

/** Saved encrypted: while the patient is still typing their details it holds their health concern. */
export function parseKonsultaState(stored: string | null | undefined): KonsultaState | null {
  if (!stored) return null;
  try {
    const s = JSON.parse(decrypt(stored)) as KonsultaState;
    return s && typeof s.step === "string" ? s : null;
  } catch {
    return null;
  }
}

/** Up to 4 open video call times over the next week, spread over the days (the soonest, then one per day). */
export function spreadTimes(days: { slots: string[] }[], max = 4): string[] {
  const out: string[] = [];
  for (const d of days) {
    if (!d.slots.length) continue;
    out.push(d.slots[0]);
    if (out.length >= max) break;
    // A later time the same day, for people who work during the day.
    const late = d.slots.find((s) => new Date(s).getUTCHours() + 8 >= 15);
    if (late && late !== d.slots[0] && out.length < max && out.length < 2) out.push(late);
    if (out.length >= max) break;
  }
  return out.slice(0, max);
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

/** Download a picture the patient sent in Messenger (Meta's CDN link), for Doc or as GCash proof. */
async function downloadImage(url: string): Promise<{ bytes: Buffer; mime: string } | null> {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return null;
    const res = await fetch(u, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    const mime = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > MAX_IMAGE_BYTES || validateUpload({ size: bytes.length, type: mime })) return null;
    return { bytes, mime };
  } catch {
    return null;
  }
}

/**
 * What this chat has not yet been shown: payment confirmed or not found, Doc's questions, Doc's answer (with the e-reseta
 * link). Marks them shown. Messenger is a private chat with the patient, so Doc's own words go here (never by SMS or email).
 */
export async function pendingMessengerUpdates(sessionId: string, now = new Date()): Promise<string[]> {
  const s = await db.consultSession.findUnique({
    where: { id: sessionId },
    include: { payments: true, files: { where: { byDoctor: true }, select: { createdAt: true } } },
  });
  if (!s) return [];
  const since = s.messengerSyncAt ?? s.createdAt;
  const doctor = await consultDoctorName();
  const items: { at: Date; text: string }[] = [];

  const confirmed = s.payments.filter((p) => p.status === "CONFIRMED" && p.reviewedAt && p.reviewedAt > since);
  if (confirmed.length) {
    let text = `Kumpirmado na po ang bayad ✅ Salamat po!`;
    if (s.videoStatus === "CONFIRMED" && s.videoAt && s.videoAt > now) {
      const page = pageMessengerUrl();
      text += ` Tatawagan po kayo ni ${doctor} dito sa Messenger sa ${formatDateTime(s.videoAt)}. Kapag may lumabas na "Allow calls", pindutin po ang Allow.${page ? ` Puwede rin po kayong tumawag sa amin sa oras na iyon: ${page}` : ""}`;
    } else if (s.wantsVideo && !s.videoAt) {
      text += ` Mag-aalok po si ${doctor} ng oras para sa video call.`;
    } else if (s.status === "SUBMITTED") {
      const start = replyClockStart(s, s.payments, true);
      const due = start ? replyDueFrom(start, await replyTiming()) : null;
      text += ` Binabasa na po ni ${doctor} ang inyong konsulta${due ? `, at sasagot siya dito bago mag-${formatDateTime(due)}` : ""}. Puwede pa po kayong magdagdag dito ng kuwento o picture ng lab results.`;
    }
    items.push({ at: confirmed[0].reviewedAt!, text });
  }
  const rejected = s.payments.filter((p) => p.status === "REJECTED" && p.reviewedAt && p.reviewedAt > since);
  if (rejected.length) {
    items.push({
      at: rejected[0].reviewedAt!,
      text: `Pasensya na po, hindi pa po namin makita ang bayad sa GCash${rejected[0].rejectReason ? ` (${rejected[0].rejectReason})` : ""}. Paki-send po ulit dito ang screenshot o ang tamang reference no.`,
    });
  }
  const fromDoc = await db.consultMessage.findMany({ where: { sessionId, sender: "DOCTOR", createdAt: { gt: since } }, orderBy: { createdAt: "asc" } });
  for (const m of fromDoc) items.push({ at: m.createdAt, text: `👩‍⚕️ ${doctor}:\n${decrypt(m.textEnc)}` });
  if (s.videoStatus === "PROPOSED" && s.videoProposedAt && s.videoProposedAt > since) {
    const options = parseVideoOptions(s.videoOptions).filter((d) => d > now);
    if (options.length) {
      items.push({
        at: s.videoProposedAt,
        text: `📹 Mga oras na puwede si ${doctor} sa video call:\n${options.map((d) => `• ${timeLabel(d.toISOString())}`).join("\n")}\n\nPumili po dito: ${consultUrl(s.token)}`,
      });
    }
  }
  if (s.sentAt && s.sentAt > since && s.doctorNoteEnc) {
    const rx = readPrescription(s);
    const hasReseta = rx.length > 0 || s.files.length > 0;
    const lines = [`👩‍⚕️ Sagot ni ${doctor}:\n\n${decrypt(s.doctorNoteEnc)}`];
    if (hasReseta) lines.push(`📄 E-reseta: ${consultUrl(s.token)}/reseta\n(Kung hihingin, i-type lang po ang inyong mobile number.)`);
    if (s.needsVisit) lines.push("Para po matingnan kayo nang personal, i-reply lang po ang BOOK para mag-schedule sa clinic.");
    items.push({ at: s.sentAt, text: lines.join("\n\n") });
  }
  // After news from Doc, the patient's next message is acknowledged again (e.g. their answer to her question).
  await db.consultSession.update({ where: { id: sessionId }, data: { messengerSyncAt: now, ...(items.length ? { messengerAckAt: null } : {}) } });
  return items.sort((a, b) => a.at.getTime() - b.at.getTime()).map((i) => i.text);
}

async function ctxFor(conversationId: string): Promise<{ ctx: KonsultaCtx; leadId: string; leadName: string }> {
  const convo = await db.conversation.findUniqueOrThrow({ where: { id: conversationId }, include: { lead: true } });
  const lead = convo.lead;
  const [doctorName, fees, gcash] = await Promise.all([consultDoctorName(), consultFees(), gcashDetails()]);
  const base = (process.env.APP_URL ?? "").replace(/\/$/, "");
  const real = lead.firstName !== "Messenger user";
  return {
    leadId: lead.id,
    leadName: [real ? lead.firstName : "", lead.lastName ?? ""].join(" ").trim(),
    ctx: {
      doctorName,
      firstName: real ? lead.firstName : undefined,
      hasFullName: real && Boolean(lead.lastName),
      mobile: lead.mobile,
      fees: { chat: fees.chat, video: fees.video },
      privacyUrl: `${base}/privacy`,
      gcash: { name: gcash.name, number: gcash.number, qrUrl: gcash.hasQr && base ? `${base}/konsulta/gcash-qr` : null },
      appUrl: await (await import("../messenger/botcake-reply")).shortKonsultaUrl(conversationId).catch(() => null),
    },
  };
}

function makeDeps(leadId: string, leadName: string, lead: { mobile: string | null }): KonsultaDeps {
  return {
    async videoTimes() {
      const { days } = await videoSlotDays({ days: 7 });
      return spreadTimes(days);
    },

    async createKonsulta(d) {
      const fullName = d.name ?? leadName;
      const { firstName, lastName } = splitName(fullName || "Pasyente");
      const mobile = d.mobile ?? lead.mobile ?? "";
      const emergency = isConsultEmergency(d.concern);
      const link = await linkConsultLead({ firstName, lastName, mobile, email: null, leadId });
      // linkConsultLead keeps a name the lead already had; a name typed for the konsulta is the better one.
      if (d.name) await db.lead.update({ where: { id: leadId }, data: { firstName, lastName } });

      let video: { at: Date; end: Date } | null = null;
      let videoTaken = false;
      if (d.choice === "VIDEO" && d.videoAt && !emergency) {
        const at = new Date(d.videoAt);
        const end = new Date(at.getTime() + (await videoCallMinutes()) * 60_000);
        if (Number.isNaN(at.getTime()) || at <= new Date() || (await videoClash(at, end))) videoTaken = true;
        else video = { at, end };
      }
      const now = new Date();
      const session = await db.consultSession.create({
        data: {
          token: newConsultToken(),
          channel: "MESSENGER",
          leadId: link.leadId,
          patientId: link.patientId,
          campaignId: link.campaignId,
          firstName,
          lastName,
          mobile,
          consentVersion: CONSULT_CONSENT_VERSION,
          consentAt: now,
          status: emergency ? "EMERGENCY" : "SUBMITTED",
          emergencyAt: emergency ? now : null,
          submittedAt: emergency ? null : now,
          wantsVideo: d.choice === "VIDEO",
          messengerSyncAt: now,
          messengerNameEnc: d.choice === "VIDEO" && leadName ? encrypt(leadName) : null,
          ...(video
            ? {
                videoStatus: "CONFIRMED",
                videoAt: video.at,
                videoEndAt: video.end,
                videoKind: "MESSENGER",
                videoUrlEnc: (await videoLinkFor("MESSENGER")) ? encrypt((await videoLinkFor("MESSENGER"))!) : null,
                videoRemindedAt: video.at.getTime() - now.getTime() < 2 * 3_600_000 ? now : null,
              }
            : d.choice === "VIDEO"
              ? { videoKind: "MESSENGER" }
              : {}),
        },
      });
      await audit({ action: "CONSENT", entity: "ConsultSession", entityId: session.id, detail: `online konsulta consent ${CONSULT_CONSENT_VERSION} (in Messenger)` });
      await addConsultMessage(session.id, "PATIENT", d.concern);
      if (emergency) {
        await addConsultMessage(session.id, "SYSTEM", emergencyMessage(await consultDoctorName()));
        await audit({ action: "EMERGENCY", entity: "ConsultSession", entityId: session.id, detail: "possible emergency in the Messenger konsulta: patient told to go to the ER / 911" });
        await notifyDoctorConsult({ emergency: true }).catch(() => undefined);
        return { sessionId: session.id, amount: 0, emergency: true };
      }
      // One GCash payment covers both: the chat fee, plus the video add-on when the patient chose a video call.
      const fees = await consultFees();
      const chat = await requestConsultPayment(session.id, "CHAT", fees.chat);
      const vid = d.choice === "VIDEO" ? await requestConsultPayment(session.id, "VIDEO", fees.videoAddon) : null;
      await audit({
        action: "SUBMIT",
        entity: "ConsultSession",
        entityId: session.id,
        detail: `Messenger konsulta: ${d.choice === "VIDEO" ? (video ? `video call booked for ${video.at.toISOString()}` : "video call, time to be offered") : "chat only"}`,
      });
      await notifyDoctorConsult().catch(() => undefined);
      return { sessionId: session.id, amount: (chat?.amountPhp ?? 0) + (vid?.amountPhp ?? 0), emergency: false, videoTaken };
    },

    async payment(sessionId) {
      const rows = await db.consultPayment.findMany({ where: { sessionId } });
      const open = rows.filter((p) => !isSettled(p));
      const due = open.reduce((n, p) => n + p.amountPhp, 0);
      const waiting = open.length > 0 && open.every((p) => p.status === "PENDING");
      return { due, waiting, settled: due === 0 };
    },

    async submitPayment(sessionId, proof) {
      const all = await db.consultPayment.findMany({ where: { sessionId } });
      const unpaid = all.filter((p) => p.status === "UNPAID" || p.status === "REJECTED");
      const targets = unpaid.length ? unpaid : all.filter((p) => p.status === "PENDING");
      if (!targets.length) return false;
      const image = proof.imageUrl ? await downloadImage(proof.imageUrl) : null;
      if (!proof.reference && !image) return false;
      for (const p of targets) {
        const proofKey = image ? await saveEncryptedFile(image.bytes) : null;
        await db.consultPayment.update({
          where: { id: p.id },
          data: {
            status: "PENDING",
            reference: proof.reference ?? p.reference,
            submittedAt: new Date(),
            rejectReason: null,
            ...(proofKey ? { proofKey, proofMime: image!.mime } : {}),
          },
        });
        await audit({ action: "SUBMIT", entity: "ConsultPayment", entityId: p.id, detail: `patient sent GCash ${proof.reference ? "ref" : ""}${proof.reference && image ? " + " : ""}${image ? "screenshot" : ""} in Messenger` });
      }
      return true;
    },

    async addFileForDoctor(sessionId, imageUrl) {
      const image = await downloadImage(imageUrl);
      if (!image || (await db.consultFile.count({ where: { sessionId } })) >= 15) return;
      const storageKey = await saveEncryptedFile(image.bytes);
      const row = await db.consultFile.create({
        data: { sessionId, filenameEnc: encrypt(`messenger-${Date.now()}.${image.mime.split("/")[1] ?? "jpg"}`), mimeType: image.mime, size: image.bytes.length, storageKey },
      });
      await addConsultMessage(sessionId, "PATIENT", "[Nag-send ng picture sa Messenger para kay Doc]");
      await db.consultSession.update({ where: { id: sessionId }, data: { newInfoAt: new Date() } });
      await audit({ action: "CREATE", entity: "ConsultFile", entityId: row.id, detail: "sent by patient in Messenger" });
      await notifyDoctorConsult().catch(() => undefined);
    },

    async addForDoctor(sessionId, text) {
      await addConsultMessage(sessionId, "PATIENT", text.slice(0, 2000));
      if (isConsultEmergency(text)) {
        await addConsultMessage(sessionId, "SYSTEM", emergencyMessage(await consultDoctorName()));
        await db.consultSession.update({ where: { id: sessionId }, data: { status: "EMERGENCY", emergencyAt: new Date(), newInfoAt: new Date() } });
        await audit({ action: "EMERGENCY", entity: "ConsultSession", entityId: sessionId, detail: "possible emergency in the Messenger konsulta: patient told to go to the ER / 911" });
        await notifyDoctorConsult({ emergency: true }).catch(() => undefined);
        return { emergency: true };
      }
      await db.consultSession.update({ where: { id: sessionId }, data: { newInfoAt: new Date() } });
      await notifyDoctorConsult().catch(() => undefined);
      return { emergency: false };
    },

    async sessionOpen(sessionId) {
      const s = await db.consultSession.findUnique({ where: { id: sessionId }, select: { status: true } });
      return Boolean(s && ["ACTIVE", "SUBMITTED", "SENT"].includes(s.status));
    },

    pendingUpdates: (sessionId) => pendingMessengerUpdates(sessionId),

    async lastAck(sessionId) {
      return (await db.consultSession.findUnique({ where: { id: sessionId }, select: { messengerAckAt: true } }))?.messengerAckAt ?? null;
    },

    async markAck(sessionId) {
      await db.consultSession.update({ where: { id: sessionId }, data: { messengerAckAt: new Date() } });
    },
  };
}

/**
 * The online konsulta in a Messenger chat. Returns the replies to send, or null when this message is not part of a
 * konsulta (the usual bot answers it). `start` begins a new one (the patient asked for online konsulta).
 */
export async function messengerKonsultaReply(conversationId: string, input: KonsultaInput, opts: { start?: boolean } = {}): Promise<OutMessage[] | null> {
  const convo = await db.conversation.findUnique({ where: { id: conversationId }, select: { konsultaState: true, lead: { select: { mobile: true } } } });
  if (!convo) return null;
  let state = parseKonsultaState(convo.konsultaState);
  if (!state && !opts.start) return null;
  if (!(await konsultaInMessenger())) {
    // Switched off mid-way: an open konsulta still finishes in the chat, a half-filled one is dropped.
    if (state?.step !== "OPEN") {
      if (state) await db.conversation.update({ where: { id: conversationId }, data: { konsultaState: null } });
      return null;
    }
  }
  const { ctx, leadId, leadName } = await ctxFor(conversationId);
  const save = (s: KonsultaState | null) => db.conversation.update({ where: { id: conversationId }, data: { konsultaState: s ? encrypt(JSON.stringify(s)) : null } });

  if (state) {
    const r = await stepKonsulta(ctx, state, input, makeDeps(leadId, leadName, convo.lead));
    if (r) {
      await save(r.state);
      return r.replies;
    }
    // Not for the konsulta (closed by Doc, or a long question while choosing): forget it, and maybe start over.
    if (state.step === "OPEN") {
      await save(null);
      state = null;
    } else if (!opts.start) {
      return null;
    }
  }
  if (!opts.start) return null;
  const r = startKonsulta(ctx);
  await save(r.state);
  return r.replies;
}
