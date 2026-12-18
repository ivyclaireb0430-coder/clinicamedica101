import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "../db";
import { audit } from "../audit";
import { decrypt, decryptJson, encrypt } from "../crypto";
import { sendEmail } from "../email";
import { doctorEmail } from "../google";
import { getNumberSetting, getSetting, setSetting } from "../settings";
import { formatDateTime, todayManila } from "../time";
import { sendToContact } from "../outreach";
import { consultFees, feeSummary, reviewWhere } from "./payment";
import { replyClinicHours, replyClockAllHours, replyPromiseText, videoCallMinutes } from "./schedule";
import { ageFromBirthDate, CONSULT_LESSON_KINDS, type ConsultLessonKind, type ConsultLine, type ConsultProfile, type ConsultSummary } from "./ai";

export const CONSULT_STATUSES = ["ACTIVE", "EMERGENCY", "SUBMITTED", "SENT", "CLOSED"] as const;
export const CONSULT_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Kausap pa ang AI",
  EMERGENCY: "Emergency",
  SUBMITTED: "Para kay Doc",
  SENT: "Nasagot na ni Doc",
  CLOSED: "Sarado",
};

export type RxLine = { drug: string; form: string; sig: string; qty: string; brand?: string };

export async function consultDoctorName(): Promise<string> {
  return (await getSetting("consultDoctorName")) || (await getSetting("landingDoctorName")) || "ang doktor";
}

/** Online konsulta is open to patients: switched on and an AI key is available. */
/** "Maria Clara Santos" → first "Maria Clara", last "Santos". One word = first name only. */
export function splitName(full: string): { firstName: string; lastName: string | null } {
  const parts = full.trim().split(/\s+/);
  if (parts.length < 2) return { firstName: parts[0].slice(0, 60), lastName: null };
  return { firstName: parts.slice(0, -1).join(" ").slice(0, 60), lastName: parts[parts.length - 1].slice(0, 60) };
}

/** Konsulta is open when the owner turned it on. The AI is optional (Owner, Dec 7 2026): no key or no credits never closes it. */
export async function consultOpen(): Promise<boolean> {
  return (await getSetting("consultEnabled")) === "1";
}

export function newConsultToken(): string {
  return randomBytes(24).toString("base64url");
}

export function consultUrl(token: string): string {
  return `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/konsulta/${token}`;
}

/** Count one AI call against today's konsulta cap. False when the cap is reached. */
export async function takeConsultQuota(): Promise<boolean> {
  const today = todayManila();
  const [day, count] = (await getSetting("consultUsage")).split(":");
  const used = day === today ? Number(count) || 0 : 0;
  if (used >= (await getNumberSetting("consultDailyLimit"))) return false;
  await setSetting("consultUsage", `${today}:${used + 1}`);
  return true;
}

export type ConsultLessonRow = { id: string; kind: ConsultLessonKind; text: string; createdAt: Date };

/** Most lessons the AI reads. Saving stops at this number instead of silently leaving the newest ones out. */
export const MAX_CONSULT_LESSONS = 300;

export async function loadConsultLessons(): Promise<ConsultLessonRow[]> {
  const rows = await db.consultLesson.findMany({ orderBy: { createdAt: "asc" }, take: MAX_CONSULT_LESSONS });
  return rows.map((r) => ({ ...r, kind: ((CONSULT_LESSON_KINDS as readonly string[]).includes(r.kind) ? r.kind : "STYLE") as ConsultLessonKind }));
}

export async function loadConsultLines(sessionId: string): Promise<ConsultLine[]> {
  const rows = await db.consultMessage.findMany({ where: { sessionId }, orderBy: { createdAt: "asc" }, take: 300 });
  return rows
    .filter((m) => m.sender !== "SYSTEM")
    .map((m) => ({ from: m.sender === "PATIENT" ? "patient" : m.sender === "DOCTOR" ? "doctor" : "ai", text: decrypt(m.textEnc) }));
}

export async function consultProfile(session: { firstName: string; birthDate: string | null; sex: string | null }): Promise<ConsultProfile> {
  const [doctorName, clinicName, note, lessons, fees, replyHours, videoMin, allHours] = await Promise.all([
    consultDoctorName(),
    getSetting("clinicName"),
    getSetting("consultFeeNote"),
    loadConsultLessons(),
    consultFees(),
    replyClinicHours(),
    videoCallMinutes(),
    replyClockAllHours(),
  ]);
  const timing =
    `Bukas 24 oras ang chat konsulta: puwedeng magsimula, magpadala kay Doc, at magbayad kahit gabi o madaling-araw. ` +
    `Kung gusto ng pasyente ng video call kahit nakapagpadala na siya ng chat lang, puwede niyang pindutin ang "Gusto ko ng video call" sa kanyang konsulta page. ` +
    `Sumasagot si Doc (kasama ang e-reseta kung kailangan) ${replyPromiseText(replyHours, allHours)} matapos ma-confirm ang bayad; makikita ng pasyente ang eksaktong oras sa konsulta page. ` +
    `Kung kailangan ng video call, mag-aalok si Doc ng mga bakanteng ${videoMin}-minutong oras sa schedule niya, at ang pasyente ang pipili ng puwede sa kanya (o magsasabi kung kailan siya puwede); kapag pareho nang payag, sasabihin sa pasyente ang petsa at oras.`;
  return {
    doctorName,
    clinicName,
    feeNote: [feeSummary(fees), note, timing].filter(Boolean).join(" "),
    lessons: lessons.map((l) => ({ kind: l.kind, text: l.text })),
    patient: { firstName: session.firstName, age: ageFromBirthDate(session.birthDate, todayManila()), sex: session.sex },
  };
}

export async function addConsultMessage(sessionId: string, sender: "PATIENT" | "AI" | "SYSTEM" | "DOCTOR", text: string) {
  const now = new Date();
  await db.$transaction([
    db.consultMessage.create({ data: { sessionId, sender, textEnc: encrypt(text) } }),
    db.consultSession.update({ where: { id: sessionId }, data: { lastMessageAt: now } }),
  ]);
}

/**
 * Link the consult to a lead so it shows in the pipeline and the privacy tools (access export, erasure) cover it.
 * Prefers the Messenger lead the patient came from, then an open lead with the same mobile, else a new lead.
 */
export async function linkConsultLead(input: { firstName: string; lastName: string | null; mobile: string; email: string | null; leadId?: string | null; campaignId?: string | null }, now = new Date()) {
  const note = `${todayManila(now)} Online konsulta`;
  const existing = input.leadId
    ? await db.lead.findUnique({ where: { id: input.leadId } })
    : await db.lead.findFirst({ where: { mobile: input.mobile, stage: { not: "LOST" } }, orderBy: { createdAt: "desc" } });
  if (existing) {
    await db.lead.update({
      where: { id: existing.id },
      data: {
        lastContactAt: now,
        firstName: existing.firstName === "Messenger user" ? input.firstName : existing.firstName,
        lastName: existing.lastName ?? input.lastName,
        mobile: existing.mobile ?? input.mobile,
        email: existing.email ?? input.email,
        campaignId: existing.campaignId ?? input.campaignId ?? null,
        privacyConsent: true,
        consentAt: existing.consentAt ?? now,
        notes: [existing.notes, note].filter(Boolean).join("\n").slice(-2000),
      },
    });
    const patient = await db.patient.findUnique({ where: { leadId: existing.id }, select: { id: true } });
    return { leadId: existing.id, patientId: patient?.id ?? null, campaignId: existing.campaignId ?? input.campaignId ?? null };
  }
  const lead = await db.lead.create({
    data: {
      firstName: input.firstName,
      lastName: input.lastName,
      mobile: input.mobile,
      email: input.email,
      source: "WEBSITE",
      landingPage: "konsulta",
      campaignId: input.campaignId ?? null,
      privacyConsent: true,
      consentAt: now,
      notes: note,
      stageChanges: { create: { toStage: "NEW" } },
    },
  });
  await audit({ action: "CREATE", entity: "Lead", entityId: lead.id, detail: "online konsulta" });
  return { leadId: lead.id, patientId: null, campaignId: lead.campaignId };
}

const CONSULT_NOTIFY_THROTTLE_MS = 15 * 60 * 1000;

/** Email the doctor that konsulta chats wait for her. Counts and a link only, no patient details. Emergencies skip the throttle. */
/** Answered konsulta where the patient added something Doc hasn't seen yet. Doc closes a konsulta herself. */
export const FOLLOW_UP_WHERE = { status: "SENT", newInfoAt: { not: null } } as const;

export async function notifyDoctorConsult(opts: { emergency?: boolean } = {}, now = new Date()): Promise<void> {
  const last = await getSetting("lastConsultNotifyAt");
  if (!opts.emergency && last && now.getTime() - new Date(last).getTime() < CONSULT_NOTIFY_THROTTLE_MS) return;
  const to = await doctorEmail();
  if (!to) return;
  const [waiting, emergencies, followUps] = await Promise.all([
    db.consultSession.count({ where: await reviewWhere() }),
    db.consultSession.count({ where: { status: "EMERGENCY", closedAt: null } }),
    db.consultSession.count({ where: FOLLOW_UP_WHERE }),
  ]);
  // With pay-first on, an unpaid konsulta is not Doc's yet: she is emailed once its payment is confirmed.
  if (!opts.emergency && waiting === 0 && followUps === 0) return;
  const subject = opts.emergency
    ? "⚠️ Clinica Medica 101: possible emergency in an online konsulta"
    : waiting > 0
      ? `Clinica Medica 101: ${waiting} online konsulta ${waiting === 1 ? "waits" : "wait"} for your review`
      : "Clinica Medica 101: a patient added information to an online konsulta";
  const body = [
    opts.emergency ? "May online konsulta na mukhang emergency. Sinabihan na ang pasyente na pumunta sa ER o tumawag sa 911." : "",
    `Para kay Doc: ${waiting}. May dagdag mula sa pasyente: ${followUps}. Emergency na hindi pa sarado: ${emergencies}.`,
    `Buksan: ${process.env.APP_URL ?? ""}/consults`,
    "(Walang patient details sa email na ito para sa privacy.)",
  ]
    .filter(Boolean)
    .join("\n\n");
  const result = await sendEmail(to, subject, body).catch(() => ({ ok: false }));
  if (result.ok) await setSetting("lastConsultNotifyAt", now.toISOString());
}

export const VIDEO_KINDS = ["MESSENGER", "MEET", "ZOOM", "JITSI", "OTHER"] as const;
export type VideoKind = (typeof VIDEO_KINDS)[number];
export const VIDEO_LABELS: Record<VideoKind, string> = {
  MESSENGER: "Messenger video call (Facebook Page ng clinic)",
  MEET: "Google Meet",
  ZOOM: "Zoom",
  JITSI: "Jitsi (bagong room)",
  OTHER: "Ibang link",
};

/** Owner, Dec 6 2026: Doc can video call the patient in Messenger, from the clinic's Facebook Page, instead of a Zoom link. */
export function isMessengerCall(s: { videoKind?: string | null }): boolean {
  return s.videoKind === "MESSENGER";
}

/** The clinic Page's Messenger link (m.me), so the patient can open the chat or call the Page. Null when the Page username is not set. */
export function pageMessengerUrl(): string | null {
  const page = (process.env.FB_PAGE_USERNAME ?? "").trim();
  return /^[\w.-]{3,50}$/.test(page) ? `https://m.me/${page}` : null;
}

/** Messenger calls need the patient's Messenger chat with the Page: Meta lets the Page call only people who message it. */
export function canMessengerCall(conversation: { psid?: string | null } | null | undefined): boolean {
  return Boolean(conversation?.psid);
}

/** The video call kind Doc's form starts on: the default in settings, if it can be used for this patient. */
export function defaultVideoKind(pref: string, opts: { meetLink: string; zoomLink: string; messenger: boolean }): VideoKind {
  const usable = (k: string) =>
    (k === "MESSENGER" && opts.messenger) || (k === "MEET" && Boolean(opts.meetLink)) || (k === "ZOOM" && Boolean(opts.zoomLink)) || k === "JITSI";
  if (usable(pref)) return pref as VideoKind;
  return opts.meetLink ? "MEET" : opts.zoomLink ? "ZOOM" : "JITSI";
}

/** A link that is safe to show to a patient as a button: https only, no credentials, sane length. */
export function safeVideoUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" || u.username || u.password || raw.length > 500) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/**
 * The video call link for a kind: the doctor's saved Meet or Zoom link, a new private Jitsi room, or a pasted link.
 * For Messenger there is no room link: Doc calls the patient from the Page, so this is the Page's m.me link (or null).
 */
export async function videoLinkFor(kind: VideoKind, pasted = ""): Promise<string | null> {
  if (kind === "MESSENGER") return pageMessengerUrl();
  if (kind === "JITSI") return `https://meet.jit.si/ClinicaMedica101-${randomBytes(12).toString("hex")}`;
  if (kind === "MEET") return safeVideoUrl(await getSetting("consultMeetLink"));
  if (kind === "ZOOM") return safeVideoUrl(await getSetting("consultZoomLink"));
  return safeVideoUrl(pasted);
}

export type PatientNotice = "reply" | "question" | "video-proposed" | "video" | "video-reminder" | "video-cancelled" | "paid" | "video-paid";

/** Patient texts for each notice. Only the konsulta link goes out, never health details or the video link itself. */
export function patientNoticeText(
  kind: PatientNotice,
  s: { firstName: string; token: string; videoAt: Date | null; videoKind?: string | null },
  doctor: string,
  opts: { minutes?: number; replyDue?: Date | null } = {},
): { text: string; subject: string } {
  const link = consultUrl(s.token);
  const when = s.videoAt ? formatDateTime(s.videoAt) : "";
  const len = opts.minutes ? ` (${opts.minutes} minuto)` : "";
  if (isMessengerCall(s)) {
    const page = pageMessengerUrl();
    const how = `Tatawagan po kayo ni ${doctor} sa Messenger, mula sa Facebook Page ng clinic. Kapag may lumabas na "call request" o "Allow calls" sa chat, pindutin po ang Allow para matawagan kayo.${page ? ` Puwede rin po kayong tumawag sa Page sa oras na iyon: ${page}` : ""}`;
    switch (kind) {
      case "video-proposed":
        return {
          subject: `Pumili ng oras para sa Messenger video call kay ${doctor}`,
          text: `Hi ${s.firstName}! Gusto po kayong makausap ni ${doctor} sa Messenger video call. Pumili po ng oras na puwede kayo (o sabihin kung kailan kayo puwede) dito: ${link}`,
        };
      case "video":
        return {
          subject: `Kumpirmado: Messenger video call kay ${doctor} sa ${when}`,
          text: `Hi ${s.firstName}! Kumpirmado na po ang video call ninyo kay ${doctor} sa ${when}${len}. ${how} Detalye: ${link}`,
        };
      case "video-reminder":
        return {
          subject: `Paalala: Messenger video call kay ${doctor} sa ${when}`,
          text: `Hi ${s.firstName}! Paalala po: ang video call ninyo kay ${doctor} ay sa ${when}. Humanap ng tahimik na lugar at buksan ang Messenger. ${how}`,
        };
      case "video-paid":
        return {
          subject: `Kumpirmado ang bayad sa video call kay ${doctor}`,
          text: `Hi ${s.firstName}! Kumpirmado na po ang bayad sa video call. Kita tayo sa ${when}. ${how}`,
        };
      default:
        break;
    }
  }
  switch (kind) {
    case "video-proposed":
      return {
        subject: `Pumili ng oras para sa video call kay ${doctor}`,
        text: `Hi ${s.firstName}! Gusto po kayong makausap ni ${doctor} sa video call. Pumili po ng oras na puwede kayo (o sabihin kung kailan kayo puwede) dito: ${link}`,
      };
    case "video":
      return {
        subject: `Kumpirmado: video call kay ${doctor} sa ${when}`,
        text: `Hi ${s.firstName}! Kumpirmado na po ang video call ninyo kay ${doctor} sa ${when}${len}. Buksan po ito sa oras na iyon at pindutin ang "Sumali sa video call": ${link}`,
      };
    case "video-reminder":
      return {
        subject: `Paalala: video call kay ${doctor} sa ${when}`,
        text: `Hi ${s.firstName}! Paalala po: ang video call ninyo kay ${doctor} ay sa ${when}. Humanap ng tahimik na lugar at buksan ito sa oras na iyon: ${link}`,
      };
    case "video-cancelled":
      return {
        subject: `Na-cancel ang video call kay ${doctor}`,
        text: `Hi ${s.firstName}! Pasensya na po, na-cancel ang video call ninyo kay ${doctor}. Makikita ninyo rito ang bagong oras kapag na-schedule ulit: ${link}`,
      };
    case "question":
      return {
        subject: `May tanong si ${doctor} tungkol sa inyong konsulta`,
        text: `Hi ${s.firstName}! May tanong po si ${doctor} tungkol sa inyong online konsulta. Paki-sagot po dito para matuloy ang inyong evaluation at reseta: ${link}`,
      };
    case "paid":
      return {
        subject: `Kumpirmado ang bayad: online konsulta kay ${doctor}`,
        text: opts.replyDue
          ? `Hi ${s.firstName}! Kumpirmado na po ang bayad. Asahan ang sagot ni ${doctor} at ang e-reseta (kung kailangan) bago mag-${formatDateTime(opts.replyDue)}. Dito ninyo ito mababasa: ${link}`
          : `Hi ${s.firstName}! Kumpirmado na po ang bayad. Babasahin na ni ${doctor} ang inyong konsulta: ${link}`,
      };
    case "video-paid":
      return {
        subject: `Kumpirmado ang bayad sa video call kay ${doctor}`,
        text: `Hi ${s.firstName}! Kumpirmado na po ang bayad sa video call. Kita tayo sa ${when}. Pindutin ang "Sumali sa video call" dito sa oras na iyon: ${link}`,
      };
    default:
      return {
        subject: `Sagot ni ${doctor} sa inyong online konsulta`,
        text: `Hi ${s.firstName}! Nakasagot na po si ${doctor} sa inyong online konsulta. Buksan po ito para mabasa: ${link}`,
      };
  }
}

export async function notifyPatientConsult(sessionId: string, kind: PatientNotice = "reply") {
  const s = await db.consultSession.findUniqueOrThrow({
    where: { id: sessionId },
    include: {
      lead: { select: { conversation: { select: { id: true, psid: true, lastUserMessageAt: true, viaBotcake: true, konsultaState: true } } } },
      payments: { select: { kind: true, status: true, reviewedAt: true } },
    },
  });
  const convo = s.lead?.conversation ?? null;
  const { chatHoldsSession } = await import("./messenger");
  const inChat = s.channel === "MESSENGER" && chatHoldsSession(convo?.konsultaState, sessionId);
  // Owner, Dec 18 2026: a konsulta held in Messenger gets Doc's answer, questions and payment news in the chat itself,
  // when the app can message the chat (its own Messenger connection, within Meta's 24-hour window).
  if (inChat && convo && !convo.viaBotcake) {
    const { withinWindow, sendText } = await import("../messenger/meta");
    if (withinWindow(convo.lastUserMessageAt)) {
      const { pendingMessengerUpdates } = await import("./messenger");
      const { storeOutgoing } = await import("../messenger/handler");
      const texts = await pendingMessengerUpdates(sessionId);
      let ok = texts.length > 0;
      for (const text of texts) {
        const r = await sendText(convo.psid, { text });
        await storeOutgoing(convo.id, text, "BOT", r);
        if (r.error) ok = false;
      }
      if (ok) return { channel: "MESSENGER", ok: true };
      // Not delivered: show it again on the patient's next message, and fall back to text or email below.
      if (texts.length) await db.consultSession.update({ where: { id: sessionId }, data: { messengerSyncAt: s.messengerSyncAt } });
    }
  }
  const doctor = await consultDoctorName();
  const { replyClockStart, replyDueFrom, replyTiming } = await import("./schedule");
  const { payFirst } = await import("./payment");
  let replyDue: Date | null = null;
  if (kind === "paid") {
    const start = replyClockStart(s, s.payments, await payFirst());
    replyDue = start ? replyDueFrom(start, await replyTiming()) : null;
  }
  const minutes = s.videoAt && s.videoEndAt ? Math.round((s.videoEndAt.getTime() - s.videoAt.getTime()) / 60_000) : await videoCallMinutes();
  const notice = patientNoticeText(kind, s, doctor, { minutes, replyDue });
  // A Messenger konsulta: the patient can also read it in the chat, by sending any message there.
  const text = inChat && ["reply", "question", "paid"].includes(kind)
    ? `${notice.text} Mababasa rin po ninyo ito sa Messenger: mag-reply lang po ng OK sa chat namin.`
    : notice.text;
  return sendToContact({ firstName: s.firstName, email: s.email, mobile: s.mobile, conversation: convo }, text, { subject: notice.subject });
}

/** Email Doc that the patient answered her video call offer. A link only, no patient details. */
export async function notifyDoctorVideo(sessionId: string, answer: "picked" | "other-time" | "upgrade") {
  const to = await doctorEmail();
  if (!to) return;
  const subject = {
    picked: "Clinica Medica 101: pumili na ng oras ang pasyente para sa video call",
    "other-time": "Clinica Medica 101: humihingi ng ibang oras ang pasyente para sa video call",
    upgrade: "Clinica Medica 101: gusto ng pasyente ng video call sa halip na chat lang",
  }[answer];
  const body = [
    {
      picked: "Pumayag na ang pasyente sa isa sa mga oras na inalok ninyo. Naka-book na ito sa Calendar.",
      "other-time": "Hindi puwede ang pasyente sa mga oras na inalok ninyo. Tingnan ang sagot niya at mag-alok ng ibang oras.",
      upgrade: "Chat lang ang pinili ng pasyente noong una, pero gusto na niya ng video call. Mag-alok ng mga oras sa konsulta page.",
    }[answer],
    `Buksan: ${process.env.APP_URL ?? ""}/consults/${sessionId}`,
    "(Walang patient details sa email na ito para sa privacy.)",
  ].join("\n\n");
  await sendEmail(to, subject, body).catch(() => undefined);
}

/**
 * Cron: remind the patient about an hour before a scheduled video call, once. A call set less than 2 hours ahead is
 * saved as already reminded, since the scheduling notice just went out.
 */
export async function runVideoCallReminders(now = new Date()) {
  const due = await db.consultSession.findMany({
    where: {
      status: { in: ["ACTIVE", "SUBMITTED", "SENT"] },
      videoStatus: "CONFIRMED",
      videoAt: { gt: now, lte: new Date(now.getTime() + 75 * 60_000) },
      videoRemindedAt: null,
    },
    select: { id: true },
  });
  let videoReminders = 0;
  for (const s of due) {
    await db.consultSession.update({ where: { id: s.id }, data: { videoRemindedAt: now } });
    const r = await notifyPatientConsult(s.id, "video-reminder").catch(() => ({ ok: false }));
    if (r.ok) videoReminders++;
  }
  return { videoReminders };
}

export function readSummary(session: { summaryEnc: string | null }): ConsultSummary | null {
  return decryptJson<ConsultSummary>(session.summaryEnc);
}

export function readPrescription(session: { prescriptionEnc: string | null }): RxLine[] {
  return decryptJson<RxLine[]>(session.prescriptionEnc) ?? [];
}

/** Mobile number check, so a forwarded or leaked link alone doesn't open the chat or the doctor's reply. */
export function mobileMatches(stored: string, typed: string): boolean {
  const digits = (s: string) => s.replace(/\D/g, "").slice(-10);
  const a = digits(stored);
  const b = digits(typed);
  return a.length === 10 && a === b;
}

export const CONSULT_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

export function consultCookieName(sessionId: string): string {
  return `konsulta_${sessionId}`;
}

/** Cookie value proving this browser started the consult or typed the right mobile number. */
export function consultCookieValue(sessionId: string): string {
  const key = process.env.ENCRYPTION_KEY || process.env.AUTH_SECRET || "";
  return createHmac("sha256", key).update(`konsulta:${sessionId}`).digest("base64url");
}

export function consultCookieValid(sessionId: string, value: string | undefined): boolean {
  if (!value) return false;
  const expected = consultCookieValue(sessionId);
  return value.length === expected.length && timingSafeEqual(Buffer.from(value), Buffer.from(expected));
}

/** Clinic letterhead and Doc's details for any printed reseta. */
export async function resetaLetterhead() {
  const [clinicName, clinicAddress, clinicPhone, doctorName, licenseNo, ptrNo, s2No] = await Promise.all([
    getSetting("clinicName"),
    getSetting("clinicAddress"),
    getSetting("clinicPhone"),
    consultDoctorName(),
    getSetting("consultLicenseNo"),
    getSetting("consultPtrNo"),
    getSetting("consultS2No"),
  ]);
  return { clinicName, clinicAddress, clinicPhone, doctorName, licenseNo, ptrNo, s2No };
}

/** Doc's signature for the online e-reseta, as a data URL so it is only ever sent inside a reseta page (no public image link). */
export async function resetaSignature(): Promise<string | undefined> {
  const key = await getSetting("consultSignatureKey");
  if (!key) return undefined;
  const { readEncryptedFile } = await import("../files");
  const bytes = await readEncryptedFile(key).catch(() => null);
  return bytes ? `data:image/png;base64,${bytes.toString("base64")}` : undefined;
}

/** Everything the e-reseta needs for one consult. */
export async function resetaProps(session: {
  id: string;
  firstName: string;
  lastName: string | null;
  birthDate: string | null;
  sex: string | null;
  sentAt: Date | null;
  prescriptionEnc: string | null;
}) {
  const { formatDate } = await import("../time");
  return {
    ...(await resetaLetterhead()),
    signatureSrc: await resetaSignature(),
    patientName: [session.firstName, session.lastName].filter(Boolean).join(" "),
    age: ageFromBirthDate(session.birthDate, todayManila()),
    sex: session.sex && session.sex !== "UNDISCLOSED" ? session.sex : null,
    date: formatDate(session.sentAt ?? new Date()),
    lines: readPrescription(session),
    reference: `OK-${session.id.slice(-8).toUpperCase()}`,
  };
}
