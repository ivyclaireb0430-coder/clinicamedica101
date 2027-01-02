import { db } from "./db";
import { getSetting, setSetting } from "./settings";
import { doctorEmail } from "./google";
import { sendEmail } from "./email";

const NOTIFY_THROTTLE_MS = 30 * 60 * 1000;

/**
 * Tell the doctor that Messenger conversations need a personal reply.
 * Contains no patient names or messages — only a count and a link. Throttled to once per 30 minutes.
 */
export async function notifyDoctor(now = new Date()): Promise<void> {
  const last = await getSetting("lastDoctorNotifyAt");
  if (last && now.getTime() - new Date(last).getTime() < NOTIFY_THROTTLE_MS) return;
  const to = await doctorEmail();
  if (!to) return;
  const count = await db.conversation.count({ where: { needsDoctor: true } });
  const result = await sendEmail(
    to,
    `Clinica Medica 101: ${count} Messenger ${count === 1 ? "conversation needs" : "conversations need"} your reply`,
    `${count} Messenger message(s) need the doctor's reply.\n\nOpen the inbox: ${process.env.APP_URL ?? ""}/inbox\n\n(No patient details in this email, for privacy.)`,
  ).catch(() => ({ ok: false }));
  if (result.ok) await setSetting("lastDoctorNotifyAt", now.toISOString());
}
