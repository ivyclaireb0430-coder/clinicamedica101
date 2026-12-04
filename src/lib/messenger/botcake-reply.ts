import { db } from "../db";
import { encrypt, decrypt } from "../crypto";
import { getSetting } from "../settings";
import { renderScript } from "../scripts";
import { notifyDoctor } from "../notify";
import { decideAiReply, generateAiDecision, type AiDecision } from "./ai";
import { aiApiKey, aiEnabled, loadClinicFacts, loadHistory, loadStyleExamples, takeAiQuota } from "./ai-context";
import { findOrCreateConversation, storeOutgoing } from "./handler";
import { bookingUrl } from "./booking-link";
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

export function botcakeTexts(decision: AiDecision | null, handoffText: string, bookUrl: string | null): { texts: string[]; byAi: boolean; flagDoctor: boolean } {
  // No AI answer (AI off, daily cap, or an error): a plain acknowledgement; staff see it in the Inbox.
  if (!decision) return { texts: [STAFF_LATER_TEXT], byAi: false, flagDoctor: true };
  if (decision.action === "handoff") return { texts: [decision.reply || handoffText], byAi: Boolean(decision.reply), flagDoctor: true };
  const texts = [decision.reply];
  if (decision.action === "book" && bookUrl) texts.push(bookingLine(bookUrl));
  return { texts: texts.filter(Boolean), byAi: true, flagDoctor: Boolean(decision.notifyDoctor) };
}

/** Answer one patient message that Botcake forwarded. Records it in the clinic inbox; sends nothing to Messenger. */
export async function answerBotcake(input: BotcakeInput): Promise<string[]> {
  const psid = botcakeConversationId(input.id);
  const { conversation } = await findOrCreateConversation(psid, undefined, input.name);
  const now = new Date();
  await db.message.create({ data: { conversationId: conversation.id, direction: "IN", sender: "PATIENT", textEnc: encrypt(input.text) } });
  await db.conversation.update({ where: { id: conversation.id }, data: { lastUserMessageAt: now, lastMessageAt: now, unread: { increment: 1 } } });
  await db.lead.update({ where: { id: conversation.leadId }, data: { lastContactAt: now } });

  const lead = conversation.lead;
  const firstName = lead.firstName === "Messenger user" ? undefined : lead.firstName;
  let decision: AiDecision | null = null;
  if (await aiEnabled()) {
    const [facts, history, examples, health] = await Promise.all([
      loadClinicFacts(), loadHistory(conversation.id), loadStyleExamples(), getSetting("aiHealthInquiries"),
    ]);
    decision = await decideAiReply(
      { text: input.text, facts: `${facts}\n\n${BOTCAKE_CHANNEL_NOTE}`, history, firstName, examples, allowHealth: health === "1" },
      async (args) => ((await takeAiQuota()) ? generateAiDecision({ ...args, apiKey: await aiApiKey() }) : null),
    );
  }

  const handoffScript = (await db.script.findUnique({ where: { key: "doctor_handoff" } }))?.body ?? "Salamat po sa mensahe ninyo. Sasagutin po kayo ng aming staff sa lalong madaling panahon.";
  const handoffText = renderScript(handoffScript, { first_name: firstName ?? "po" }).replace("[link]", `${process.env.APP_URL ?? ""}/privacy`);
  const { texts, byAi, flagDoctor } = botcakeTexts(decision, handoffText, bookingUrl(conversation.id));

  for (const t of texts) await storeOutgoing(conversation.id, t, byAi ? "AI" : "BOT", {});
  if (flagDoctor) {
    await db.conversation.update({ where: { id: conversation.id }, data: { needsDoctor: true, needsDoctorAt: new Date() } });
    await notifyDoctor().catch(() => undefined);
  }
  return texts;
}
