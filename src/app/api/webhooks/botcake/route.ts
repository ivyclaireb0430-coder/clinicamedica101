import { NextResponse } from "next/server";
import { createRateLimiter } from "@/lib/funnel";
import { botcakeResponse, keyMatches, missingFields, parseBotcakeInput } from "@/lib/messenger/botcake";
import { answerBotcake, botcakeKey } from "@/lib/messenger/botcake-reply";
import { setSetting } from "@/lib/settings";

// Botcake asks here for the AI's answer to a patient's message on the real Page (until Meta approves our app).
// 60 an hour per chat: an online konsulta in Messenger is a real conversation with Doc (Owner, Dec 18 2026).
const allow = createRateLimiter(60, 60 * 60 * 1000);

async function readInput(req: Request): Promise<Record<string, unknown>> {
  const url = new URL(req.url);
  const fields: Record<string, unknown> = Object.fromEntries(url.searchParams);
  if (req.method !== "POST") return fields;
  const type = req.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) Object.assign(fields, await req.json());
    else if (type.includes("form")) Object.assign(fields, Object.fromEntries(await req.formData()));
    else {
      const raw = await req.text();
      if (raw.trim().startsWith("{")) Object.assign(fields, JSON.parse(raw));
    }
  } catch {
    // fall back to the query string
  }
  return fields;
}

/** For the status line in Settings → Messenger. Never stores the message or the key. */
async function note(result: string, method: string) {
  try {
    await setSetting("botcakeLastCall", JSON.stringify({ at: new Date().toISOString(), result, method }));
  } catch {
    // status only
  }
}

async function handle(req: Request) {
  const expected = await botcakeKey();
  const given = new URL(req.url).searchParams.get("key") ?? req.headers.get("x-botcake-key") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!keyMatches(given, expected)) {
    if (expected) await note("wrong_key", req.method);
    return new Response("Forbidden", { status: 403 });
  }

  const fields = await readInput(req);
  const input = parseBotcakeInput(fields);
  if (!input) {
    await note(`missing:${missingFields(fields).join(",")}`, req.method);
    return NextResponse.json({ error: "Missing psid or text", ...botcakeResponse([]) }, { status: 400 });
  }
  if (!allow(input.id)) {
    await note("rate_limited", req.method);
    return NextResponse.json(botcakeResponse([]), { status: 429 });
  }

  try {
    const { texts, aiStatus } = await answerBotcake(input);
    await note(aiStatus === "ai" || aiStatus === "konsulta" ? "ok" : `fallback:${aiStatus}`, req.method);
    return NextResponse.json(botcakeResponse(texts));
  } catch (err) {
    console.error("Botcake AI reply failed:", (err as Error).name);
    await note("error", req.method);
    return NextResponse.json(botcakeResponse([]), { status: 500 });
  }
}

export const POST = handle;
export const GET = handle;
