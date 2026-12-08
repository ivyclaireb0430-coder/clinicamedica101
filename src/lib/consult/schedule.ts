import { db } from "../db";
import { ACTIVE_APPOINTMENT_STATUSES } from "../constants";
import { getNumberSetting, getSetting } from "../settings";
import { openSlots, overlaps, type Interval, type Rule } from "../slots";
import { addDays, manilaDateString, manilaToUtc, todayManila, weekdayOf } from "../time";

/**
 * Timing for online konsulta (Owner, Nov 30 2026):
 * - A live konsulta with Doc (video call) goes into an open slot of the clinic schedule, so it never clashes with a
 *   face-to-face patient, a Google Calendar event, or another video call. The patient is told the date and time.
 * - A chat-only konsulta gets a promised reply time: Doc answers within N clinic hours (Settings → Schedule) after the
 *   payment is confirmed, so a konsulta paid at night counts from the next clinic opening.
 * - Owner, Dec 6 2026: the chat konsulta is open 24 hours (it is not live), so patients can start, send and pay anytime.
 *   Settings → Online konsulta can also count the reply time in plain hours (24/7) instead of clinic hours.
 */

/** Konsulta statuses where a scheduled video call still holds its slot. */
export const VIDEO_HOLD_STATUSES = ["ACTIVE", "SUBMITTED", "SENT"];

export async function videoCallMinutes(): Promise<number> {
  const n = Math.round(await getNumberSetting("consultVideoMin"));
  return Math.min(120, Math.max(10, Number.isFinite(n) ? n : 30));
}

export async function replyClinicHours(): Promise<number> {
  const n = await getNumberSetting("consultReplyHours");
  return Math.min(72, Math.max(1, Number.isFinite(n) ? n : 7));
}

/** Reply time counted in plain hours, day and night (Settings → Online konsulta), instead of clinic hours. */
export async function replyClockAllHours(): Promise<boolean> {
  return (await getSetting("consultReplyClock")) === "ALL";
}

/** End of a video call that was saved before calls had an end time: assume the usual length. */
export function videoEnd(s: { videoAt: Date | null; videoEndAt?: Date | null }, minutes = 30): Date | null {
  if (!s.videoAt) return null;
  return s.videoEndAt ?? new Date(s.videoAt.getTime() + minutes * 60_000);
}

/** The times Doc offered for a video call (ISO strings in the DB), as dates. */
export function parseVideoOptions(raw: string | null | undefined): Date[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.map((x) => new Date(String(x))).filter((d) => !Number.isNaN(d.getTime())) : [];
  } catch {
    return [];
  }
}

/**
 * Video calls of other konsulta in a time range, as busy intervals: agreed calls, and the times Doc offered while the
 * patient has not picked yet (held so the offer stays true).
 */
export async function konsultaVideoBusy(from: Date, to: Date, excludeSessionId?: string): Promise<Interval[]> {
  const minutes = await videoCallMinutes();
  const not = excludeSessionId ? { id: { not: excludeSessionId } } : {};
  const [agreed, offered] = await Promise.all([
    db.consultSession.findMany({
      where: { videoAt: { not: null, lt: to, gt: new Date(from.getTime() - 3 * 3_600_000) }, status: { in: VIDEO_HOLD_STATUSES }, ...not },
      select: { videoAt: true, videoEndAt: true },
    }),
    db.consultSession.findMany({ where: { videoStatus: "PROPOSED", status: { in: VIDEO_HOLD_STATUSES }, ...not }, select: { videoOptions: true } }),
  ]);
  return [
    ...agreed.map((r) => ({ startAt: r.videoAt as Date, endAt: videoEnd(r, minutes) as Date })),
    ...offered.flatMap((r) => parseVideoOptions(r.videoOptions).map((d) => ({ startAt: d, endAt: new Date(d.getTime() + minutes * 60_000) }))),
  ].filter((b) => b.endAt > from && b.startAt < to);
}

/** Everything that takes Doc's time: clinic appointments, Google Calendar busy times, and konsulta video calls. */
export async function doctorBusy(from: Date, to: Date, excludeSessionId?: string): Promise<Interval[]> {
  const [appts, external, video] = await Promise.all([
    db.appointment.findMany({
      where: { status: { in: ACTIVE_APPOINTMENT_STATUSES }, startAt: { lt: to }, endAt: { gt: from } },
      select: { startAt: true, endAt: true },
    }),
    db.externalBusy.findMany({ where: { startAt: { lt: to }, endAt: { gt: from } }, select: { startAt: true, endAt: true } }),
    konsultaVideoBusy(from, to, excludeSessionId),
  ]);
  return [...appts, ...external, ...video];
}

export type VideoSlotDay = { date: string; slots: string[] }; // ISO start times

/** Open video call slots for the next `days` days, inside the clinic schedule, never on top of anything else. */
export async function videoSlotDays(opts: { excludeSessionId?: string; days?: number; now?: Date } = {}): Promise<{ minutes: number; days: VideoSlotDay[] }> {
  const now = opts.now ?? new Date();
  const days = opts.days ?? 14;
  const minutes = await videoCallMinutes();
  const today = todayManila(now);
  const last = addDays(today, days - 1);
  const [rules, blocked, busy] = await Promise.all([
    db.scheduleRule.findMany(),
    db.blockedDate.findMany({ where: { date: { gte: today, lte: last } } }),
    doctorBusy(manilaToUtc(today, "00:00"), manilaToUtc(addDays(last, 1), "00:00"), opts.excludeSessionId),
  ]);
  const blockedDates = blocked.map((b) => b.date);
  const out: VideoSlotDay[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    const open = openSlots({ date, durationMin: minutes, rules, blockedDates, busy, now, minNoticeMin: 30 });
    if (open.length) out.push({ date, slots: open.map((s) => s.startAt.toISOString()) });
  }
  return { minutes, days: out };
}

/** Does a video call at this time clash with a clinic appointment, Google busy time, or another video call? */
export async function videoClash(startAt: Date, endAt: Date, excludeSessionId?: string): Promise<boolean> {
  const busy = await doctorBusy(startAt, endAt, excludeSessionId);
  return busy.some((b) => overlaps({ startAt, endAt }, b));
}

/**
 * The moment `hours` of clinic time have passed since `from`. Clinic time is the weekly schedule (Settings → Schedule)
 * minus closed dates. With no schedule at all, plain hours are used. Pure, for tests.
 */
export function addClinicHours(from: Date, hours: number, rules: Rule[], blockedDates: string[]): Date {
  if (!rules.length) return new Date(from.getTime() + hours * 3_600_000);
  let left = hours * 3_600_000;
  const start = manilaDateString(from);
  for (let i = 0; i < 400; i++) {
    const date = addDays(start, i);
    if (blockedDates.includes(date)) continue;
    const windows = rules
      .filter((r) => r.weekday === weekdayOf(date))
      .map((r) => ({ startAt: manilaToUtc(date, r.startTime), endAt: manilaToUtc(date, r.endTime) }))
      .sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
    for (const w of windows) {
      const s = Math.max(w.startAt.getTime(), from.getTime());
      if (s >= w.endAt.getTime()) continue;
      const span = w.endAt.getTime() - s;
      if (span >= left) return new Date(s + left);
      left -= span;
    }
  }
  return new Date(from.getTime() + hours * 3_600_000);
}

type Payment = { kind: string; status: string; reviewedAt: Date | null };

/**
 * When Doc's reply clock starts for a konsulta, or null when it has not started (still talking to the AI, or the
 * konsulta fee is not confirmed yet with pay-first on, or a video call is still being agreed). After a video call, the
 * clock starts when the call ends.
 */
export function replyClockStart(
  s: { status: string; submittedAt: Date | null; videoAt?: Date | null; videoEndAt?: Date | null; videoStatus?: string | null },
  payments: Payment[],
  payFirstOn: boolean,
): Date | null {
  if (s.status !== "SUBMITTED" || !s.submittedAt) return null;
  // Doc wants to talk first and the time is not agreed yet: the reply comes after the call.
  if (s.videoStatus === "PROPOSED" || s.videoStatus === "DECLINED") return null;
  const chat = payments.find((p) => p.kind === "CHAT");
  const chatOpen = chat && chat.status !== "CONFIRMED" && chat.status !== "WAIVED";
  if (payFirstOn && chatOpen) return null;
  const times = [s.submittedAt.getTime()];
  if (chat?.reviewedAt && !chatOpen) times.push(chat.reviewedAt.getTime());
  const end = videoEnd({ videoAt: s.videoAt ?? null, videoEndAt: s.videoEndAt });
  if (end) times.push(end.getTime());
  return new Date(Math.max(...times));
}

export type ReplyTiming = { hours: number; rules: Rule[]; blockedDates: string[]; allHours?: boolean };

/** The schedule and promised hours, read once for a page. */
export async function replyTiming(now = new Date()): Promise<ReplyTiming> {
  const today = todayManila(now);
  const [hours, rules, blocked, allHours] = await Promise.all([
    replyClinicHours(),
    db.scheduleRule.findMany(),
    db.blockedDate.findMany({ where: { date: { gte: addDays(today, -1), lte: addDays(today, 60) } } }),
    replyClockAllHours(),
  ]);
  return { hours, rules, blockedDates: blocked.map((b) => b.date), allHours };
}

export function replyDueFrom(start: Date, t: ReplyTiming): Date {
  if (t.allHours) return new Date(start.getTime() + t.hours * 3_600_000);
  return addClinicHours(start, t.hours, t.rules, t.blockedDates);
}

/** "sa loob ng 7 oras ng clinic" in patient words ("sa loob ng 7 oras" when counted day and night). */
export function replyPromiseText(hours: number, allHours = false): string {
  return allHours ? `sa loob ng ${hours} oras` : `sa loob ng ${hours} oras ng clinic`;
}

/** Short schedule text for patients, e.g. "Lun–Linggo 2:00 PM–9:00 PM". Empty without a schedule. */
export function clinicHoursText(rules: Rule[]): string {
  if (!rules.length) return "";
  // English day names (Owner, Dec 8 2026: people read English dates more easily).
  const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const fmt = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  };
  const byTime = new Map<string, number[]>();
  for (const r of rules) {
    const k = `${fmt(r.startTime)}–${fmt(r.endTime)}`;
    byTime.set(k, [...(byTime.get(k) ?? []), r.weekday]);
  }
  return [...byTime.entries()]
    .map(([time, days]) => {
      const d = [...new Set(days)].sort((a, b) => a - b);
      const label = d.length === 7 ? "Daily" : d.map((x) => names[x].slice(0, 3)).join(", ");
      return `${label} ${time}`;
    })
    .join("; ");
}
