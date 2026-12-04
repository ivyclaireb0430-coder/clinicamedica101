import { NextResponse } from "next/server";
import { createRateLimiter } from "@/lib/funnel";
import { botcakeResponse, keyMatches, parseBotcakeInput } from "@/lib/messenger/botcake";
import { answerBotcake, botcakeKey } from "@/lib/messenger/botcake-reply";

// Botcake asks here for the AI's answer to a patient's message on the real Page (until Meta approves our app).
const allow = createRateLimiter(20, 60 * 60 * 1000);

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

async function handle(req: Request) {
  const expected = await botcakeKey();
  const given = new URL(req.url).searchParams.get("key") ?? req.headers.get("x-botcake-key") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!keyMatches(given, expected)) return new Response("Forbidden", { status: 403 });

  const input = parseBotcakeInput(await readInput(req));
  if (!input) return NextResponse.json({ error: "Missing psid or text", ...botcakeResponse([]) }, { status: 400 });
  if (!allow(input.id)) return NextResponse.json(botcakeResponse([]), { status: 429 });

  try {
    return NextResponse.json(botcakeResponse(await answerBotcake(input)));
  } catch (err) {
    console.error("Botcake AI reply failed:", (err as Error).name);
    return NextResponse.json(botcakeResponse([]), { status: 500 });
  }
}

export const POST = handle;
export const GET = handle;
