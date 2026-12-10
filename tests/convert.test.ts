import { describe, expect, it } from "vitest";
import { formatOpenTimes, isPlanInquiry, renderConvertText, VALUE_REPLY_MARK, waitingAck, WAITING_ACKS } from "@/lib/messenger/convert";
import { botcakeTexts, bookingLine } from "@/lib/messenger/botcake-reply";
import { replyProblems, SYSTEM_PROMPT } from "@/lib/messenger/ai";
import { SETTING_DEFAULTS } from "@/lib/settings";
import { nudgeDue } from "@/lib/lead-nudges";
import { manilaToUtc } from "@/lib/time";

describe("treatment price / plan questions (owner, Dec 9 2026)", () => {
  it("spots the questions from real ad leads", () => {
    expect(isPlanInquiry("Yung 21 days na isang round 4,500 lang Ang magagastos o 21x4,500?")).toBe(true);
    expect(isPlanInquiry("Ah ganun po ba? Everyday 4,500? Sa loob ng 21 days?")).toBe(true);
    expect(isPlanInquiry("Naka confine po ba sa clinic nyo dapat?")).toBe(true);
    expect(isPlanInquiry("magkano po")).toBe(true);
    expect(isPlanInquiry("saan po kayo located")).toBe(false);
  });
  it("the value reply offers the consultation, never a treatment price", () => {
    const t = renderConvertText(SETTING_DEFAULTS.valueReplyText, {
      firstName: "Noza", consultFee: "₱1,000", times: "Bukas (Huwebes) 2 PM at 3 PM", link: "https://x/b/abc", konsultaLink: "https://x/k/abc",
    });
    expect(t).toMatch(/^Magandang tanong po, Noza/);
    expect(t).toContain(VALUE_REPLY_MARK);
    expect(t).toContain("consultation (₱1,000)");
    expect(t).toContain("Bakante po: Bukas (Huwebes) 2 PM at 3 PM");
    // Owner, Dec 10 2026: one link only; online is a reply word
    expect(t).toContain("https://x/b/abc");
    expect(t).not.toContain("https://x/k/abc");
    expect(t).not.toMatch(/4,500/);
  });
  it("drops lines with no value (online konsulta off, no open times)", () => {
    const t = renderConvertText(SETTING_DEFAULTS.valueReplyText, { consultFee: "₱1,000", times: "", link: "https://x/b/abc", konsultaLink: null });
    expect(t).toMatch(/^Magandang tanong po 😊/);
    expect(t).not.toMatch(/Bakante|\{/);
    expect(t).toContain("https://x/b/abc");
  });
  it("Botcake: a price question gets the offer, not 'noted po', even while waiting for Doc", () => {
    const r = botcakeTexts({ action: "handoff", reply: "" }, "handoff", "https://x/b/a", { count: 4 }, "fallback", { valueText: "OFFER" });
    expect(r.texts).toEqual(["OFFER"]);
    expect(botcakeTexts(null, "handoff", "https://x/b/a", null, "fallback", { valueText: "OFFER" }).texts).toEqual(["OFFER"]);
    // never for an urgent message
    expect(botcakeTexts({ action: "handoff", reply: "", urgent: true }, "handoff", null, null, "f", { valueText: "OFFER" }).texts[0]).not.toBe("OFFER");
  });
  it("Botcake: the waiting reply gives a next step", () => {
    const w = waitingAck(0, { link: "https://x/b/a", konsultaLink: null });
    expect(w).toContain("https://x/b/a");
    expect(waitingAck(1, { link: "https://x/b/a", konsultaLink: null })).toContain("https://x/b/a");
    expect(waitingAck(1, { link: "https://x/b/a", konsultaLink: "https://x/k/a" })).toContain("https://x/k/a");
    expect(waitingAck(0, { link: null, konsultaLink: null })).toBeNull();
    expect(WAITING_ACKS.length).toBe(3);
    const r = botcakeTexts({ action: "handoff", reply: "" }, "h", "https://x/b/a", { count: 0 }, "f", { waitingText: w });
    expect(r.texts).toEqual([w]);
  });
  it("Botcake: an AI answer to a price question ends with the booking link and open times", () => {
    const r = botcakeTexts({ action: "answer", reply: "Si Doc po ang magsasabi." }, "h", "https://x/b/a", null, "f", {
      planInquiry: true, booking: { times: "Bukas 2 PM", konsultaUrl: "https://x/k/a" },
    });
    expect(r.texts[1]).toBe(bookingLine("https://x/b/a", { times: "Bukas 2 PM", konsultaUrl: "https://x/k/a" }));
    expect(r.texts[1]).toMatch(/^🕑 Pinakamalapit na bakante: Bukas 2 PM\n📅/);
  });
  it("AI replies may not repeat a treatment amount", () => {
    expect(replyProblems("Opo, 4,500 po per day.", "Consultation: ₱1,000")).toContain("unknown amount 4,500");
    expect(replyProblems("Consultation po ay ₱1,000.", "Consultation: ₱1,000")).toEqual([]);
  });
  it("the AI prompt follows the owner's rules", () => {
    expect(SYSTEM_PROMPT).toMatch(/never quote, confirm, calculate or repeat any treatment/);
    expect(SYSTEM_PROMPT).toMatch(/never offer a free call, free chat or free time with the doctor/);
    expect(SYSTEM_PROMPT).toMatch(/Not for price, plan, schedule or general questions/);
  });
});

describe("soonest open times", () => {
  const now = manilaToUtc("2026-12-09", "23:00"); // Wednesday night
  it("lists up to 3, at most 2 a day, in Tagalog", () => {
    const starts = ["14:00", "14:30", "15:00"].map((t) => manilaToUtc("2026-12-10", t)).concat([manilaToUtc("2026-12-11", "17:30")]);
    expect(formatOpenTimes(starts, now)).toBe("Bukas (Huwebes) 2 PM at 2:30 PM, Biyernes 5:30 PM");
    expect(formatOpenTimes([], now)).toBe("");
  });
});

describe("automatic follow-up of leads who didn't book", () => {
  const now = manilaToUtc("2026-12-10", "17:00");
  const h = (n: number) => new Date(now.getTime() - n * 3_600_000);
  const base = { stage: "REPLIED", nudgeCount: 0, hasBooking: false, canMessenger: true, hasSmsOrEmail: true };
  it("1st: in Messenger about 20 hours later, inside the 24-hour window", () => {
    expect(nudgeDue({ ...base, lastPatientAt: h(21) }, now)).toBe(1);
    expect(nudgeDue({ ...base, lastPatientAt: h(10) }, now)).toBeNull();
    expect(nudgeDue({ ...base, lastPatientAt: h(21), canMessenger: false }, now)).toBeNull();
  });
  it("2nd: day 3 by SMS or email, never for old leads", () => {
    expect(nudgeDue({ ...base, nudgeCount: 1, lastPatientAt: h(73) }, now)).toBe(2);
    expect(nudgeDue({ ...base, lastPatientAt: h(73) }, now)).toBe(2);
    expect(nudgeDue({ ...base, nudgeCount: 1, lastPatientAt: h(73), hasSmsOrEmail: false }, now)).toBeNull();
    expect(nudgeDue({ ...base, nudgeCount: 1, lastPatientAt: h(24 * 8) }, now)).toBeNull();
    expect(nudgeDue({ ...base, nudgeCount: 2, lastPatientAt: h(73) }, now)).toBeNull();
  });
  it("never for booked leads", () => {
    expect(nudgeDue({ ...base, stage: "BOOKED", lastPatientAt: h(21) }, now)).toBeNull();
    expect(nudgeDue({ ...base, hasBooking: true, lastPatientAt: h(21) }, now)).toBeNull();
  });
});
