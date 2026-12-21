import Anthropic from "@anthropic-ai/sdk";
import { db } from "./db";
import { decryptOptional, encrypt } from "./crypto";
import { readEncryptedFile } from "./files";
import { getSetting } from "./settings";
import { aiApiKey } from "./messenger/ai-context";
import { DEFAULT_AI_MODEL } from "./messenger/ai";

/**
 * Owner, Dec 21 2026: the AI reads what is written in uploaded chart files (handwritten SOAP notes, lab results,
 * reseta) and the text is saved encrypted, so the Chart search finds words inside the files. Only when the owner
 * turned it on. The text is for search only; it is never sent to the patient and never changes the file.
 */

const SYSTEM = `You transcribe a page from a doctor's patient chart at a clinic in the Philippines (SOAP notes, lab results, or treatment and prescriptions). The writing may be handwritten, in English, Tagalog or Taglish, with medical abbreviations.

Write out everything readable, line by line, in the original language and spelling. Keep numbers, units, dates, drug names and doses exactly as written. Write [?] for a word you cannot read. Do not add, explain, correct, summarise or diagnose: only transcribe. Output plain text only.`;

let client: { key: string; client: Anthropic } | null = null;
function getClient(apiKey: string) {
  if (client?.key !== apiKey) client = { key: apiKey, client: new Anthropic({ apiKey, timeout: 120_000, maxRetries: 1 }) };
  return client.client;
}

export async function chartAiOn(): Promise<boolean> {
  return (await getSetting("chartAiRead")) === "1" && Boolean(await aiApiKey());
}

/** Read one file. Null on any failure or refusal. Never logs content. */
export async function transcribeChartFile(input: { bytes: Buffer; mimeType: string; apiKey: string }): Promise<string | null> {
  const data = input.bytes.toString("base64");
  const file: Anthropic.Beta.BetaContentBlockParam =
    input.mimeType === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
      : { type: "image", source: { type: "base64", media_type: input.mimeType === "image/png" ? "image/png" : "image/jpeg", data } };
  try {
    const response = await getClient(input.apiKey).beta.messages.create({
      model: process.env.ANTHROPIC_MODEL || DEFAULT_AI_MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: SYSTEM,
      messages: [{ role: "user", content: [file, { type: "text", text: "Transcribe this chart file." }] }],
    });
    if (response.stop_reason !== "end_turn" && response.stop_reason !== "max_tokens") return null;
    const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
    return text || null;
  } catch (err) {
    console.error("Chart AI read failed:", err instanceof Anthropic.APIError ? `${err.status} ${err.name}` : (err as Error).name);
    return null;
  }
}

/** Read chart files the AI has not read yet (a few at a time). Runs after each upload and from the reminders cron. */
export async function runChartReading(limit = 5) {
  if (!(await chartAiOn())) return { chartFilesRead: 0 };
  const apiKey = (await aiApiKey())!;
  const files = await db.attachment.findMany({
    where: { chartEntryId: { not: null }, textStatus: null },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  let chartFilesRead = 0;
  for (const f of files) {
    // Claim the file first so an overlapping run doesn't read it twice.
    const claimed = await db.attachment.updateMany({ where: { id: f.id, textStatus: null }, data: { textStatus: "READING" } });
    if (!claimed.count) continue;
    const bytes = await readEncryptedFile(f.storageKey).catch(() => null);
    const text = bytes ? await transcribeChartFile({ bytes, mimeType: f.mimeType, apiKey }) : null;
    await db.attachment.update({ where: { id: f.id }, data: text ? { textEnc: encrypt(text), textStatus: "DONE" } : { textStatus: "FAILED" } });
    if (text) chartFilesRead++;
  }
  return { chartFilesRead };
}

export function chartText(a: { textEnc: string | null }): string | null {
  return decryptOptional(a.textEnc);
}
