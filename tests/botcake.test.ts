import { describe, expect, it } from "vitest";
import { missingFields, botcakeConversationId, botcakeResponse, keyMatches, newBotcakeKey, parseBotcakeInput } from "@/lib/messenger/botcake";
import { botcakeTexts, STAFF_LATER_TEXT } from "@/lib/messenger/botcake-reply";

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
    expect(r.texts).toEqual(["Sige po!", "📅 Pumili po ng petsa at oras dito: https://x/book/t"]);
    expect(r.byAi).toBe(true);
    expect(r.flagDoctor).toBe(false);
  });
  it("hands off to staff when there is no AI answer", () => {
    expect(botcakeTexts(null, "staff", null)).toEqual({ texts: [STAFF_LATER_TEXT], byAi: false, flagDoctor: true });
    expect(botcakeTexts({ action: "handoff", reply: "" }, "staff", null).texts).toEqual(["staff"]);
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
