import { describe, expect, it } from "vitest";
import { missingFields, botcakeConversationId, botcakeResponse, keyMatches, newBotcakeKey, parseBotcakeInput } from "@/lib/messenger/botcake";
import { botcakeTexts, fallbackTemplate, isOnlineInquiry, renderFallback, renderOnlineReply, STAFF_LATER_TEXT } from "@/lib/messenger/botcake-reply";
import { OLD_FALLBACK_TEXTS, SETTING_DEFAULTS } from "@/lib/settings";
import { newBookCode } from "@/lib/messenger/booking-link";

describe("Botcake input", () => {
  it("reads common field names", () => {
    expect(parseBotcakeInput({ psid: "123", text: " magkano po? ", first_name: "Ana" })).toEqual({ id: "123", text: "magkano po?", name: "Ana" });
    expect(parseBotcakeInput({ messenger_user_id: 99, last_user_input: "hi" })).toEqual({ id: "99", text: "hi", name: undefined });
  });
  it("rejects missing or unfilled variables", () => {
    expect(parseBotcakeInput({ psid: "1" })).toBeNull();
    expect(parseBotcakeInput({ psid: "{{psid}}", text: "hi" })).toBeNull();
    expect(parseBotcakeInput({ psid: "1", text: "{{last_user_input}}" })).toBeNull();
    expect(parseBotcakeInput({ psid: "1", text: "hi", first_name: "{{first_name}}" })?.name).toBeUndefined();
  });
  it("names the missing fields", () => {
    expect(missingFields({ psid: "{{psid}}", text: "" })).toEqual(["psid", "text"]);
    expect(missingFields({ psid: "12", text: "{{last_text_input}}" })).toEqual(["text"]);
    expect(missingFields({ psid: "12", text: "hi" })).toEqual([]);
  });
  it("keeps numeric ids and hashes others", () => {
    expect(botcakeConversationId("2456")).toBe("2456");
    expect(botcakeConversationId("abc")).toMatch(/^bc_[0-9a-f]{24}$/);
  });
});

describe("Botcake response", () => {
  it("returns the texts in every common shape", () => {
    const r = botcakeResponse(["Isa", " ", "Dalawa"]);
    expect(r.messages).toEqual([{ text: "Isa" }, { text: "Dalawa" }]);
    expect(r.content.messages).toEqual([{ type: "text", text: "Isa" }, { type: "text", text: "Dalawa" }]);
    expect(r.reply).toBe("Isa\n\nDalawa");
  });
  it("checks the key", () => {
    const k = newBotcakeKey();
    expect(keyMatches(k, k)).toBe(true);
    expect(keyMatches("x", k)).toBe(false);
    expect(keyMatches(null, k)).toBe(false);
    expect(keyMatches(k, null)).toBe(false);
  });
});

describe("Botcake texts from the AI decision", () => {
  it("adds the booking link for a booking answer", () => {
    const r = botcakeTexts({ action: "book", reply: "Sige po!" }, "staff", "https://x/book/t");
    expect(r.texts).toEqual(["Sige po!", "📅 Pumili po ng petsa at oras dito:\nhttps://x/book/t"]);
    expect(r.byAi).toBe(true);
    expect(r.flagDoctor).toBe(false);
  });
  it("hands off to staff when there is no AI answer", () => {
    expect(botcakeTexts(null, "staff", null)).toEqual({ texts: [STAFF_LATER_TEXT], byAi: false, flagDoctor: true });
    expect(botcakeTexts({ action: "handoff", reply: "" }, "staff.", null).texts[0]).toMatch(/^staff\. Mas mainam po/);
  });
  it("flags health questions for the doctor", () => {
    expect(botcakeTexts({ action: "answer", reply: "Ok po", notifyDoctor: true }, "staff", null).flagDoctor).toBe(true);
  });
});

describe("Botcake channel note", () => {
  it("tells the AI there are no buttons", async () => {
    const { BOTCAKE_CHANNEL_NOTE } = await import("@/lib/messenger/botcake-reply");
    expect(BOTCAKE_CHANNEL_NOTE).toMatch(/no buttons/);
    expect(BOTCAKE_CHANNEL_NOTE).toMatch(/action "book"/);
  });
});

describe("No ER wording (owner's rule)", () => {
  const OLD = "Salamat po sa pagbahagi, Ana. Para masagot ito nang tama at ligtas, ipapasa ko po ito sa doktor at siya mismo ang sasagot. Kung emergency po ito (hal. hirap huminga, matinding pananakit ng dibdib), pumunta po agad sa pinakamalapit na ER.";
  it("drops the ER sentence from the saved script and invites to the clinic", async () => {
    const { handoffText, CLINIC_INVITE } = await import("@/lib/messenger/bot");
    const t = handoffText(OLD);
    expect(t).not.toMatch(/\bER\b|emergency/i);
    expect(t).toContain("ipapasa ko po ito sa doktor");
    expect(t).toContain(CLINIC_INVITE);
  });
  it("urgent messages: staff alerted, no ER; self-harm adds the crisis hotline", async () => {
    const { handoffText, URGENT_LINE, CRISIS_LINE, CLINIC_INVITE } = await import("@/lib/messenger/bot");
    const u = handoffText(OLD, { urgent: true });
    expect(u).toContain(URGENT_LINE);
    expect(u).not.toContain(CLINIC_INVITE);
    expect(u).not.toMatch(/\bER\b/);
    expect(handoffText(OLD, { urgent: true, selfHarm: true })).toContain(CRISIS_LINE);
  });
  it("AI replies that mention the ER are not sent", async () => {
    const { replyProblems, decideAiReply } = await import("@/lib/messenger/ai");
    expect(replyProblems("Pumunta po kayo sa pinakamalapit na ER.", "")).toContain("ER mention");
    expect(replyProblems("Welcome po sa Clinica Medica 101", "")).not.toContain("ER mention");
    const d = await decideAiReply({ text: "hirap po huminga", facts: "", history: [] }, async () => null);
    expect(d).toMatchObject({ action: "handoff", urgent: true });
  });
  it("does not repeat the long hand-off text in a recently handed-off chat", () => {
    const r = botcakeTexts({ action: "handoff", reply: "" }, "long text", null, { count: 4 });
    expect(r.texts[0]).not.toBe("long text");
    expect(botcakeTexts({ action: "handoff", reply: "", urgent: true }, "long text", null, { count: 4 }).texts[0]).toContain("long text");
  });
});

describe("Fallback reply (editable)", () => {
  it("fills the name and booking link", () => {
    expect(renderFallback("Hello po, {first_name}! Pumili po dito: {link}", "Ana", "https://x/book/t")).toBe("Hello po, Ana! Pumili po dito: https://x/book/t");
  });
  it("drops the name cleanly and the link sentence when missing", () => {
    expect(renderFallback("Hello po, {first_name}! Pumili po dito: {link}. Salamat po.", undefined, null)).toBe("Hello po! Salamat po.");
    expect(renderFallback("", undefined, null)).toBe(STAFF_LATER_TEXT);
  });
  it("is what Botcake gets when the AI gives no answer", () => {
    expect(botcakeTexts(null, "h", null, null, "custom").texts).toEqual(["custom"]);
  });
  it("default reply gives the 3 choices with prices and links (owner's wording)", () => {
    const t = renderFallback(SETTING_DEFAULTS.aiFallbackText, "Julius", "https://x/b/abc");
    expect(t).toMatch(/^Hi Julius! 😊 Face to face consultation po ito kay Dr\. Irene Lim/);
    expect(t).toMatch(/Consultation: ₱1,000 \(Senior\/PWD: ₱800\)\nhttps:\/\/app\.clinicamedica101\.org\/start\/consultation/);
    expect(t).toMatch(/Vector Scan promo: ₱3,000 \(dati ₱16,000\)\nhttps:\/\/app\.clinicamedica101\.org\/start\/vector-scan/);
    expect(t).toMatch(/Chat konsulta: ₱500\n📹 Video call: ₱1,000/);
    expect(t.endsWith("\nhttps://app.clinicamedica101.org/konsulta")).toBe(true);
    expect(renderFallback(SETTING_DEFAULTS.aiFallbackText, undefined, null)).toMatch(/^Hi! 😊 Face to face/);
  });
  it("drops the link lines cleanly from a custom wording when there is no link", () => {
    const t = renderFallback("Hi {first_name}!\n\n💰 ₱1,000\n\n📅 Pumili po dito:\n{link}", "Ana", null);
    expect(t).not.toMatch(/\{link\}|dito:/);
    expect(t).toMatch(/₱1,000/);
  });
  it("treats the earlier default wording as the new default, and keeps the owner's own", () => {
    for (const old of OLD_FALLBACK_TEXTS) expect(fallbackTemplate(old)).toBe(SETTING_DEFAULTS.aiFallbackText);
    expect(fallbackTemplate("")).toBe(SETTING_DEFAULTS.aiFallbackText);
    expect(fallbackTemplate("Sariling sagot {link}")).toBe("Sariling sagot {link}");
  });
  it("makes short, random booking codes", () => {
    const a = newBookCode();
    expect(a).toMatch(/^[A-Za-z2-9]{10}$/);
    expect(newBookCode()).not.toBe(a);
  });
  it("spots questions about online konsulta, but not emergencies", () => {
    for (const t of ["may online consultation po ba?", "pwede po video call?", "hindi po ako makakapunta, malayo po ako", "nasa probinsya po ako", "Online po?"]) {
      expect(isOnlineInquiry(t)).toBe(true);
    }
    for (const t of ["magkano po?", "saan po kayo?", "pa-schedule po bukas"]) expect(isOnlineInquiry(t)).toBe(false);
    expect(isOnlineInquiry("online po? hirap po akong huminga")).toBe(false);
  });
  it("fills in the online reply: name, fees and the short link on its own line", () => {
    const t = renderOnlineReply(SETTING_DEFAULTS.onlineReplyText, "Julius", { chat: "₱500", video: "₱1,000" }, "https://x/k/abc");
    expect(t).toMatch(/^Hi Julius! /);
    expect(t).toMatch(/Chat konsulta: ₱500/);
    expect(t).toMatch(/Video call: ₱1,000/);
    expect(t.endsWith("dito:\nhttps://x/k/abc")).toBe(true);
    expect(t).not.toMatch(/\{/);
  });
});
