import { db } from "../db";
import { getSetting, OLD_VALUE_TEXTS, SETTING_DEFAULTS } from "../settings";
import { addDays, formatPhp, manilaDateString, manilaTimeString, todayManila, weekdayOf } from "../time";
import { isConsultEmergency } from "../consult/ai";

// Owner, Dec 9 2026: lots of ad leads, none booking. Leads ask about treatment prices ("21 days 4,500?",
// "naka-confine ba?") and got only "Noted po, nakita na ng staff" while they waited for the doctor.
// The owner doesn't want treatment prices quoted before the doctor has shown the value, so the clear
// offer is the consultation itself: what it includes, its fee, and how to book it today.

/** A lead asking about treatment price, packages, number of sessions, length or confinement. */
const PLAN_INQUIRY =
  /\b(magkano|mag-?kano|hm|how much|presyo|price|prices|pricing|rate|rates|cost|costs|gastos|magagastos|babayaran|bayad|package|packages|promo|discount|sessions?|ilang (session|araw|beses|linggo|buwan)|gaano (katagal|kahaba)|how long|confine\w*|admit|admitted|i-?admit|round|rounds|per day|everyday|araw-araw)\b/i;

export function isPlanInquiry(text: string): boolean {
  return PLAN_INQUIRY.test(text) && !isConsultEmergency(text);
}

const DAY_TL = ["Linggo", "Lunes", "Martes", "Miyerkules", "Huwebes", "Biyernes", "Sabado"];

/** "2:30 PM" from "14:30". */
function clock(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}

/**
 * "Bukas (Huwebes) 2 PM at 3 PM, Biyernes 5 PM": the soonest open times, at most `perDay` a day. Pure, for tests.
 */
export function formatOpenTimes(starts: Date[], now = new Date(), max = 3, perDay = 2): string {
  const today = todayManila(now);
  const byDay = new Map<string, string[]>();
  let n = 0;
  for (const s of [...starts].sort((a, b) => a.getTime() - b.getTime())) {
    if (n >= max) break;
    const d = manilaDateString(s);
    const list = byDay.get(d) ?? [];
    if (list.length >= perDay) continue;
    list.push(clock(manilaTimeString(s)));
    byDay.set(d, list);
    n++;
  }
  return [...byDay.entries()]
    .map(([d, times]) => {
      const name = d === today ? "Ngayong araw" : d === addDays(today, 1) ? `Bukas (${DAY_TL[weekdayOf(d)]})` : DAY_TL[weekdayOf(d)];
      return `${name} ${times.join(" at ")}`;
    })
    .join(", ");
}

/** The soonest open face-to-face consultation times, as text ("" if none or on error). */
export async function nextOpenTimes(now = new Date(), days = 7): Promise<string> {
  try {
    const { getOpenSlots } = await import("../booking");
    const type = await db.consultationType.findFirst({ where: { active: true }, orderBy: { sortOrder: "asc" } });
    if (!type) return "";
    const starts: Date[] = [];
    const today = todayManila(now);
    for (let i = 0; i < days && starts.length < 6; i++) {
      const slots = await getOpenSlots(addDays(today, i), type.id, now);
      starts.push(...slots.map((s) => s.startAt));
    }
    return formatOpenTimes(starts, now);
  } catch {
    return "";
  }
}

/** The fee of the first active consultation type, e.g. "₱1,000" ("" if none). */
export async function consultFeeLabel(): Promise<string> {
  const type = await db.consultationType.findFirst({ where: { active: true }, orderBy: { sortOrder: "asc" } });
  return type ? formatPhp(type.feePhp) : "";
}

/**
 * Fill a reply template. {first_name}, {consult_fee}, {times}, {link} (face to face booking) and
 * {konsulta_link} (online konsulta). A line whose value is missing is dropped. Pure, for tests.
 */
export function renderConvertText(
  template: string,
  v: { firstName?: string; consultFee: string; times: string; link: string | null; konsultaLink: string | null },
): string {
  let t = template.trim();
  t = v.firstName ? t.replace(/\{first_name\}/g, v.firstName) : t.replace(/,?\s*\{first_name\}/g, "");
  const values: Record<string, string> = {
    consult_fee: v.consultFee,
    times: v.times,
    link: v.link ?? "",
    konsulta_link: v.konsultaLink ?? "",
  };
  const lines = t.split("\n").filter((line) => {
    const keys = [...line.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    return keys.every((k) => !(k in values) || values[k]);
  });
  return lines
    .join("\n")
    .replace(/\{(\w+)\}/g, (all, k: string) => (k in values ? values[k] : all))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export type ConvertLinks = { firstName?: string; link: string | null; konsultaLink: string | null };

async function fill(template: string, l: ConvertLinks, now: Date): Promise<string> {
  const [consultFee, times] = await Promise.all([consultFeeLabel().catch(() => ""), nextOpenTimes(now)]);
  return renderConvertText(template, { ...l, consultFee, times });
}

/** The reply to a treatment price / plan question: the consultation offer. Shorter if already sent in this chat. */
export async function valueReply(l: ConvertLinks, alreadySent: boolean, now = new Date()): Promise<string> {
  const key = alreadySent ? "valueReplyShortText" : "valueReplyText";
  const saved = (await getSetting(key)).trim();
  return fill(saved && !OLD_VALUE_TEXTS.includes(saved) ? saved : SETTING_DEFAULTS[key], l, now);
}

/** One line of the full value reply, to tell whether it was already sent in this chat. */
export const VALUE_REPLY_MARK = "Unang hakbang po ang consultation";

/**
 * Short replies while a chat waits for the doctor: each one gives the patient a next step instead of only
 * "noted po". {link} / {konsulta_link} lines drop when not available.
 */
export const WAITING_ACKS = [
  "Noted po 😊 Nakita na po ito ng aming team. Habang hinihintay si Doc, puwede na po kayong pumili ng schedule ng consultation:\n📅 {link}",
  "Sige po, nasabihan na po namin si Doc. Kung gusto n'yo pong makausap siya agad kahit nasa bahay, puwede po ang online konsulta:\n💻 {konsulta_link}",
  "Salamat po. Para masagot ito nang buo at tama para sa inyo, si Doc po mismo ang magpapaliwanag sa consultation. Pumili lang po ng oras dito:\n📅 {link}",
];

export function waitingAck(count: number, l: ConvertLinks): string | null {
  if (!l.link && !l.konsultaLink) return null;
  const pick = WAITING_ACKS[count % WAITING_ACKS.length];
  const usable = (pick.includes("{konsulta_link}") ? l.konsultaLink : l.link) ? pick : l.link ? WAITING_ACKS[0] : WAITING_ACKS[1];
  return renderConvertText(usable, { ...l, consultFee: "", times: "" });
}
