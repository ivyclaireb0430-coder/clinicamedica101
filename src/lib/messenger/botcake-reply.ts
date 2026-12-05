import { db } from "../db";
import { encrypt, decrypt } from "../crypto";
import { getSetting } from "../settings";
import { renderScript } from "../scripts";
import { notifyDoctor } from "../notify";
import { decideAiReply, generateAiDecision, type AiDecision } from "./ai";
import { aiApiKey, aiEnabled, loadClinicFacts, loadHistory, loadStyleExamples, recordAiFailure, takeAiQuota } from "./ai-context";
import { findOrCreateConversation, storeOutgoing } from "./handler";
import { bookingUrl } from "./booking-link";
import { handoffText as handoffFromScript } from "./bot";
import { botcakeConversationId, type BotcakeInput } from "./botcake";

/** The key Botcake must send; blank when the Botcake connection is off. */
export async function botcakeKey(): Promise<string | null> {
  const stored = await getSetting("botcakeKeyEnc");
  if (!stored) return null;
  try {
    return decrypt(stored);
  } catch {
    return null;
  }
}

export function bookingLine(url: string | null): string {
  return url ? `📅 Pumili po ng petsa at oras dito: ${url}` : "";
}

/** Botcake shows plain text only, so the prompt's "booking button" doesn't exist here. */
export const BOTCAKE_CHANNEL_NOTE =
  "Channel note (overrides any mention of buttons): this chat shows plain text only, with no buttons or menu. Never mention a button. To invite booking, say they can just reply that they want to book. When they want to book, set action \"book\" and say you are sending the link where they can pick a date and time; the system adds the link after your reply.";

/** The texts to send back, from the AI decision (null = no AI answer). Pure, for tests. */
export const STAFF_LATER_TEXT = "Salamat po sa mensahe! 😊 Sasagutin po kayo ng aming staff sa lalong madaling panahon.";

/**
 * The reply when the AI can't answer (limit, no credits, error), from Settings → Messenger.
 * {first_name} and {link} (the booking calendar) are filled in; an empty name drops cleanly.
 */
export function renderFallback(template: string, firstName: string | undefined, bookUrl: string | null): string {
  let t = (template || STAFF_LATER_TEXT).trim();
  t = firstName ? t.replace(/\{first_name\}/g, firstName) : t.replace(/,?\s*\{first_name\}/g, "");
  // No link available: drop the sentence that holds it.
  t = bookUrl ? t.replace(/\{link\}/g, bookUrl) : t.split(/(?<=[.!?])\s+/).filter((s) => !s.includes("{link}")).join(" ");
  return t.trim() || STAFF_LATER_TEXT;
}

/** Short follow-ups when the conversation was already passed to staff, so the same long text isn't repeated. */
export const FOLLOW_UP_ACKS = [
  "Noted po 😊 Nakita na rin po ito ng aming staff.",
  "Sige po, nasabihan na po namin sila. Salamat po sa paghihintay.",
  "Salamat po. Kasama na po ito sa ipinasa namin.",
];

export function botcakeTexts(
  decision: AiDecision | null,
  handoffText: string,
  bookUrl: string | null,
  recentHandoff: { count: number } | null = null,
  fallbackText: string = STAFF_LATER_TEXT,
): { texts: string[]; byAi: boolean; flagDoctor: boolean } {
  const scripted = !decision || (decision.action === "handoff" && !decision.reply);
  if (scripted && recentHandoff && !decision?.urgent) {
    return { texts: [FOLLOW_UP_ACKS[recentHandoff.count % FOLLOW_UP_ACKS.length]], byAi: false, flagDoctor: true };
  }
  // No AI answer (AI off, daily cap, or an error): a plain acknowledgement; staff see it in the Inbox.
  if (!decision) return { texts: [fallbackText], byAi: false, flagDoctor: true };
  if (decision.action === "handoff") {
    return { texts: [decision.reply || handoffFromScript(handoffText, decision)], byAi: Boolean(decision.reply), flagDoctor: true };
  }
  const texts = [decision.reply];
  if (decision.action === "book" && bookUrl) texts.push(bookingLine(bookUrl));
  return { texts: texts.filter(Boolean), byAi: true, flagDoctor: Boolean(decision.notifyDoctor) };
}

/** Answer one patient message that Botcake forwarded. Records it in the clinic inbox; sends nothing to Messenger. */
/** texts to send; aiStatus says whether the AI answered, or why not ("ai_off", "cap", "ai_error"). */
export async function answerBotcake(input: BotcakeInput): Promise<{ texts: string[]; aiStatus: string }> {
  const psid = botcakeConversationId(input.id);
  const { conversation } = await findOrCreateConversation(psid, undefined, input.name);
  const now = new Date();
  await db.message.create({ data: { conversationId: conversation.id, direction: "IN", sender: "PATIENT", textEnc: encrypt(input.text) } });
  await db.conversation.update({ where: { id: conversation.id }, data: { lastUserMessageAt: now, lastMessageAt: now, unread: { increment: 1 }, viaBotcake: true } });
  await db.lead.update({ where: { id: conversation.leadId }, data: { lastContactAt: now } });

  const lead = conversation.lead;
  const firstName = lead.firstName === "Messenger user" ? undefined : lead.firstName;
  let decision: AiDecision | null = null;
  let aiStatus = "ai_off";
  if (await aiEnabled()) {
    aiStatus = "ai";
    const [facts, history, examples, health] = await Promise.all([
      loadClinicFacts(), loadHistory(conversation.id), loadStyleExamples(), getSetting("aiHealthInquiries"),
    ]);
    decision = await decideAiReply(
      { text: input.text, facts: `${facts}\n\n${BOTCAKE_CHANNEL_NOTE}`, history, firstName, examples, allowHealth: health === "1" },
      async (args) => {
        if (!(await takeAiQuota())) {
          aiStatus = "cap";
          await recordAiFailure("cap");
          return null;
        }
        return generateAiDecision({
          ...args,
          apiKey: await aiApiKey(),
          onFail: (r) => {
            aiStatus = "ai_error";
            void recordAiFailure(r);
          },
        });
      },
    );
  }

  const handoffScript = (await db.script.findUnique({ where: { key: "doctor_handoff" } }))?.body ?? "Salamat po sa mensahe ninyo. Sasagutin po kayo ng aming staff sa lalong madaling panahon.";
  const body = firstName ? handoffScript : handoffScript.replace(/,?\s*\{first_name\}/g, "");
  const handoffText = renderScript(body, { first_name: firstName ?? "" }).replace("[link]", `${process.env.APP_URL ?? ""}/privacy`);
  const recent =
    conversation.needsDoctor && conversation.needsDoctorAt && now.getTime() - conversation.needsDoctorAt.getTime() < 12 * 60 * 60 * 1000
      ? { count: await db.message.count({ where: { conversationId: conversation.id, direction: "OUT" } }) }
      : null;
  const bookUrl = bookingUrl(conversation.id);
  const fallbackText = renderFallback(await getSetting("aiFallbackText"), firstName, bookUrl);
  const { texts, byAi, flagDoctor } = botcakeTexts(decision, handoffText, bookUrl, recent, fallbackText);

  for (const t of texts) await storeOutgoing(conversation.id, t, byAi ? "AI" : "BOT", {});
  if (flagDoctor) {
    await db.conversation.update({ where: { id: conversation.id }, data: { needsDoctor: true, needsDoctorAt: new Date() } });
    await notifyDoctor().catch(() => undefined);
  }
  return { texts, aiStatus };
}
