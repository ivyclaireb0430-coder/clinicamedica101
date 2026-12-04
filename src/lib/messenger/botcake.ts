import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Botcake (the Page's current chatbot) calls our AI while the Meta app waits for App Review.
 * Botcake runs on the real Page; we only answer the question and never send to Messenger ourselves.
 */

export type BotcakeInput = { id: string; text: string; name?: string };

const ID_FIELDS = ["psid", "messenger_user_id", "user_id", "page_customer_id", "customer_id", "fb_id", "id"];
const TEXT_FIELDS = ["text", "message", "last_user_input", "last_input", "user_input", "last_message", "q"];
const NAME_FIELDS = ["full_name", "name", "first_name"];

function pick(src: Record<string, unknown>, fields: string[]): string | undefined {
  for (const f of fields) {
    const v = src[f];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number") return String(v);
  }
  return undefined;
}

/** Accepts the field names chatbot builders commonly use, from a JSON body, a form or the query string. */
export function parseBotcakeInput(src: Record<string, unknown>): BotcakeInput | null {
  const id = pick(src, ID_FIELDS);
  const text = pick(src, TEXT_FIELDS);
  // An unfilled template variable such as "{{psid}}" means the block was set up wrong.
  if (!id || !text || /^\{\{.*\}\}$/.test(id) || /^\{\{.*\}\}$/.test(text)) return null;
  const name = pick(src, NAME_FIELDS);
  return { id: id.slice(0, 64), text: text.slice(0, 2000), name: name && !/^\{\{.*\}\}$/.test(name) ? name.slice(0, 80) : undefined };
}

/** Which required fields are missing or still an unfilled {{variable}}, for troubleshooting. */
export function missingFields(src: Record<string, unknown>): string[] {
  const ok = (v: string | undefined) => Boolean(v) && !/^\{\{.*\}\}$/.test(v!);
  return [ok(pick(src, ID_FIELDS)) ? "" : "psid", ok(pick(src, TEXT_FIELDS)) ? "" : "text"].filter(Boolean);
}

/** Stored as the conversation id so a Botcake contact never collides with a real Messenger PSID format check. */
export function botcakeConversationId(id: string): string {
  return /^\d+$/.test(id) ? id : `bc_${createHash("sha256").update(id).digest("hex").slice(0, 24)}`;
}

/**
 * One body that the common "JSON API" formats all read: Chatfuel-style `messages`, the v2
 * `content.messages` shape, and flat `reply`/`text` fields for builders that save a response field
 * into a custom field.
 */
export function botcakeResponse(texts: string[]) {
  const clean = texts.map((t) => t.trim()).filter(Boolean);
  const joined = clean.join("\n\n");
  return {
    messages: clean.map((text) => ({ text })),
    version: "v2",
    content: { messages: clean.map((text) => ({ type: "text", text })) },
    reply: joined,
    text: joined,
  };
}

export function newBotcakeKey(): string {
  return randomBytes(24).toString("base64url");
}

export function keyMatches(given: string | null | undefined, expected: string | null | undefined): boolean {
  if (!given || !expected) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
