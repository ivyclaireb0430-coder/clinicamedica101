import { db } from "./db";
import { audit } from "./audit";
import { getSetting, SETTING_DEFAULTS } from "./settings";
import { manilaTimeString } from "./time";
import { withinWindow } from "./messenger/meta";
import { sendToContact } from "./outreach";
import { ACTIVE_APPOINTMENT_STATUSES } from "./constants";

// Owner, Dec 9 2026: many ad leads chat and then go quiet without booking. Two automatic follow-ups:
// 1. About 20 hours after their last message, still inside Messenger's 24-hour window (the only time a
//    Page may send a promotional message in Messenger).
// 2. On day 3, by SMS or email only (Messenger doesn't allow it after 24 hours). With neither, the lead stays in
//    Leads → Needs follow-up for staff.
// Chats that came through Botcake can't get a Messenger message from the app until Meta approves it, so they only
// get the SMS/email step.

const HOUR = 3_600_000;
export const NUDGE1_AFTER_H = 20;
export const NUDGE1_BEFORE_H = 23.5;
export const NUDGE2_AFTER_H = 72;
/** Older leads are left to staff, so turning this on doesn't message every old inquiry at once. */
export const NUDGE2_BEFORE_H = 6 * 24;
const OPEN_STAGES = ["NEW", "REPLIED", "FEE_EXPLAINED"];

export type NudgeLead = {
  stage: string;
  nudgeCount: number;
  hasBooking: boolean;
  lastPatientAt: Date | null;
  canMessenger: boolean;
  hasSmsOrEmail: boolean;
};

/** Which follow-up is due now (1, 2) or none. Pure, for tests. */
export function nudgeDue(l: NudgeLead, now: Date): 1 | 2 | null {
  if (!OPEN_STAGES.includes(l.stage) || l.hasBooking || !l.lastPatientAt || l.nudgeCount >= 2) return null;
  const h = (now.getTime() - l.lastPatientAt.getTime()) / HOUR;
  if (l.nudgeCount === 0 && l.canMessenger && h >= NUDGE1_AFTER_H && h < NUDGE1_BEFORE_H) return 1;
  if (l.hasSmsOrEmail && h >= NUDGE2_AFTER_H && h < NUDGE2_BEFORE_H) return 2;
  return null;
}

/** Messages only between 8 AM and 9 PM Manila time. */
export function nudgeHours(now: Date): boolean {
  const h = Number(manilaTimeString(now).slice(0, 2));
  return h >= 8 && h < 21;
}

export async function runLeadNudges(now = new Date()) {
  const summary = { leadNudges: 0 };
  if ((await getSetting("leadNudgesEnabled")) !== "1" || !nudgeHours(now)) return summary;
  const since = new Date(now.getTime() - NUDGE2_BEFORE_H * HOUR);
  const leads = await db.lead.findMany({
    where: {
      stage: { in: OPEN_STAGES },
      nudgeCount: { lt: 2 },
      lastContactAt: { gte: since },
      appointments: { none: { status: { in: ACTIVE_APPOINTMENT_STATUSES } } },
      consults: { none: {} },
    },
    include: { conversation: { select: { id: true, psid: true, lastUserMessageAt: true, viaBotcake: true, automationPaused: true } } },
    take: 200,
  });
  if (!leads.length) return summary;

  const { shortBookingUrl } = await import("./messenger/botcake-reply");
  const { consultFeeLabel, nextOpenTimes, renderConvertText } = await import("./messenger/convert");
  const [fee, times] = await Promise.all([consultFeeLabel().catch(() => ""), nextOpenTimes(now)]);

  for (const lead of leads) {
    const c = lead.conversation;
    if (c?.automationPaused) continue; // staff took over this chat
    const lastPatientAt = c?.lastUserMessageAt ?? (c ? null : lead.lastContactAt);
    const canMessenger = Boolean(c && !c.viaBotcake && withinWindow(c.lastUserMessageAt, now));
    const step = nudgeDue(
      { stage: lead.stage, nudgeCount: lead.nudgeCount, hasBooking: false, lastPatientAt, canMessenger, hasSmsOrEmail: Boolean(lead.mobile || lead.email) },
      now,
    );
    if (!step) continue;
    const base = process.env.APP_URL?.replace(/\/$/, "") ?? "";
    const link = c ? await shortBookingUrl(c.id) : base ? `${base}/start/consultation` : null;
    if (!link) continue;
    const key = step === 1 ? "leadNudge1Text" : "leadNudge2Text";
    const firstName = lead.firstName === "Messenger user" ? undefined : lead.firstName;
    const text = renderConvertText((await getSetting(key)) || SETTING_DEFAULTS[key], { firstName, consultFee: fee, times, link, konsultaLink: null });
    const r = await sendToContact(
      {
        firstName: lead.firstName,
        email: lead.email,
        mobile: lead.mobile,
        // Step 2 never goes by Messenger; Botcake chats can't be reached from the app yet.
        conversation: step === 1 && c && !c.viaBotcake ? { id: c.id, psid: c.psid, lastUserMessageAt: c.lastUserMessageAt } : null,
      },
      text,
      { subject: "Clinica Medica 101: consultation kay Dr. Irene Lim", now },
    );
    // Counted even if it failed, so a lead is never retried every 15 minutes.
    await db.lead.update({ where: { id: lead.id }, data: { nudgeCount: step, lastNudgeAt: now } });
    await audit({ action: "SEND", entity: "Lead", entityId: lead.id, detail: `lead follow-up ${step} via ${r.channel}${r.ok ? "" : " (failed)"}` });
    if (r.ok) summary.leadNudges++;
  }
  return summary;
}
