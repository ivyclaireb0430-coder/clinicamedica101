import { db } from "../db";
import { encrypt, decrypt } from "../crypto";
import { getSetting } from "../settings";
import { renderScript } from "../scripts";
import { notifyDoctor } from "../notify";
import { decideAiReply, generateAiDecision, type AiDecision } from "./ai";
import { isConsultEmergency } from "../consult/ai";
import { aiApiKey, aiEnabled, loadClinicFacts, loadHistory, loadStyleExamples, recordAiFailure, takeAiQuota } from "./ai-context";
import { findOrCreateConversation, storeOutgoing } from "./handler";
import { bookingUrl, newBookCode } from "./booking-link";
import { OLD_FALLBACK_TEXTS, SETTING_DEFAULTS } from "../settings";
import { handoffText as handoffFromScript } from "./bot";
import { botcakeConversationId, type BotcakeInput } from "./botcake";
import { consultFeeLabel, isPlanInquiry, nextOpenTimes, VALUE_REPLY_MARK, valueReply, waitingAck } from "./convert";
import { guideStage, guideTexts, isChoiceKeyword, readChoice } from "./guide";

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

export function bookingLine(url: string | null, extra: { times?: string; konsultaUrl?: string | null } = {}): string {
  if (!url) return "";
  // Owner, Dec 9 2026: show the soonest open times, so booking feels concrete, and the online option.
  const lines = [
    extra.times ? `🕑 Pinakamalapit na bakante: ${extra.times}` : "",
    `📅 Pumili po ng petsa at oras dito:\n${url}`,
    extra.konsultaUrl ? `💻 O online konsulta kahit nasa bahay:\n${extra.konsultaUrl}` : "",
  ];
  return lines.filter(Boolean).join("\n");
}

/**
 * Owner, Dec 7 2026: the long signed link looked messy in Messenger. Plain-text chats get a short link instead,
 * /b/<code>, made once per chat. Falls back to the long link if the short one can't be made.
 */
export async function shortBookingUrl(conversationId: string): Promise<string | null> {
  const base = process.env.APP_URL?.replace(/\/$/, "");
  if (!base) return null;
  const conv = await db.conversation.findUnique({ where: { id: conversationId }, select: { bookCode: true } });
  if (conv?.bookCode) return `${base}/b/${conv.bookCode}`;
  for (let i = 0; i < 3; i++) {
    const code = newBookCode();
    try {
      await db.conversation.update({ where: { id: conversationId }, data: { bookCode: code } });
      return `${base}/b/${code}`;
    } catch {
      // code taken (very unlikely): try another
    }
  }
  return bookingUrl(conversationId);
}

/** Short link to the online konsulta form for this chat, /k/<code> (same code as the booking link). */
export async function shortKonsultaUrl(conversationId: string): Promise<string | null> {
  const booking = await shortBookingUrl(conversationId);
  return booking?.includes("/b/") ? booking.replace("/b/", "/k/") : null;
}

/** A lead asking about a konsulta from home: online, video call, can't come to the clinic, far away. */
const ONLINE_INQUIRY =
  /\b(online|on-line|teleconsult\w*|tele-?konsulta|e-?konsulta|video ?call|vcall|virtual|zoom|(hindi|di|d) (po )?(ako |kami )?(makakapunta|makapunta|makakarating|makarating)|malayo (po )?(ako|kami|kasi)|nasa (probinsya|probinsiya|abroad|ibang bansa)|out of town|from home|sa bahay lang)\b/i;

export function isOnlineInquiry(text: string): boolean {
  return ONLINE_INQUIRY.test(text) && !isConsultEmergency(text);
}

/** The online konsulta reply. Pure, for tests. */
export function renderOnlineReply(template: string, firstName: string | undefined, fees: { chat: string; video: string }, url: string | null): string {
  let t = template.trim().replace(/\{chat_fee\}/g, fees.chat).replace(/\{video_fee\}/g, fees.video);
  t = firstName ? t.replace(/\{first_name\}/g, firstName) : t.replace(/,?\s*\{first_name\}/g, "");
  return renderFallback(t, firstName, url);
}

/** Stands in for the konsulta link when the online konsulta happens in the Messenger chat (Owner, Dec 18 2026). */
export const KONSULTA_IN_CHAT_HINT = "i-reply lang po ang ONLINE dito sa chat 😊";

/** The line added to the face to face reply when online konsulta is open. */
export const ONLINE_HINT = "💻 Hindi makapunta sa clinic? I-reply lang po ang \"online\" para sa online konsulta.";

/** The fallback wording from Settings; the earlier default (with no price) counts as the new default. */
export function fallbackTemplate(saved: string): string {
  return !saved || OLD_FALLBACK_TEXTS.includes(saved.trim()) ? SETTING_DEFAULTS.aiFallbackText : saved;
}

/** Botcake shows plain text only, so the prompt's "booking button" doesn't exist here. */
export const BOTCAKE_CHANNEL_NOTE =
  "Channel note (overrides any mention of buttons): this chat shows plain text only, with no buttons or menu. Never mention a button. To invite booking, say they can just reply that they want to book. When they want to book, set action \"book\" and say you are sending the link where they can pick a date and time; the system adds the link after your reply.";

/**
 * Owner, Dec 10 2026: once Doc approves (Settings → Messenger, "Aprubado ni Doc"), replies are in her own voice and
 * vary with each patient's question, always with concern. The medical safety rules still hold.
 */
export const DOC_VOICE_NOTE =
  "Voice note (the clinic owner's rule, approved by the doctor): write as Dr. Irene Lim herself, in the first person (\"ako\", \"sa akin\"), warm and concerned, like a doctor replying on her phone. Answer what this patient actually asked, in their own words and situation, never a fixed template. In the first reply, greet them as \"si Doc Irene po ito\". Still follow every medical safety rule: speaking as the doctor does not let you assess, diagnose, interpret their results, recommend medicines or promise recovery; say instead that you need to see their labs in a consultation first. You may share one or two general, widely accepted facts about the condition they named. End with one question or one next step toward a consultation (Makati or online).";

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
  if (bookUrl) t = t.replace(/\{link\}/g, bookUrl);
  else {
    const lines = t.split("\n").map((line) => line.split(/(?<=[.!?])\s+/).filter((s) => !s.includes("{link}")).join(" "));
    // A "…dito:" or "…dito 👇" line that led into the dropped link goes too.
    t = lines.filter((line, i) => !(/(:|👇)$/.test(line.trim()) && !(lines[i + 1] ?? "").trim())).join("\n").replace(/\n{3,}/g, "\n\n");
  }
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
  convert: {
    /** The consultation offer, when the patient asked about treatment price / sessions / confinement. */
    valueText?: string | null;
    /** A short "noted" that still gives a next step (booking link), while the chat waits for Doc. */
    waitingText?: string | null;
    /** Extra lines for the booking link: soonest open times, online konsulta link. */
    booking?: { times?: string; konsultaUrl?: string | null };
    /** The patient asked about price / plan: even an AI "answer" ends with the booking link. */
    planInquiry?: boolean;
  } = {},
): { texts: string[]; byAi: boolean; flagDoctor: boolean } {
  const scripted = !decision || (decision.action === "handoff" && !decision.reply);
  // Owner, Dec 9 2026: a price / plan question never gets only "noted po" while the lead waits for Doc:
  // it gets the consultation offer (what it includes, fee, open times, links). Never for an urgent message.
  if (scripted && convert.valueText && !decision?.urgent) {
    return { texts: [convert.valueText], byAi: false, flagDoctor: false };
  }
  if (scripted && recentHandoff && !decision?.urgent) {
    return { texts: [convert.waitingText || FOLLOW_UP_ACKS[recentHandoff.count % FOLLOW_UP_ACKS.length]], byAi: false, flagDoctor: true };
  }
  // No AI answer (AI off, daily cap, or an error): a plain acknowledgement; staff see it in the Inbox.
  if (!decision) return { texts: [fallbackText], byAi: false, flagDoctor: true };
  if (decision.action === "handoff") {
    return { texts: [decision.reply || handoffFromScript(handoffText, decision)], byAi: Boolean(decision.reply), flagDoctor: true };
  }
  const texts = [decision.reply];
  const withLink = decision.action === "book" || (convert.planInquiry && !/\/b\/|\/book\//.test(decision.reply));
  if (withLink && bookUrl) texts.push(bookingLine(bookUrl, convert.booking));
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

  const { consultOpen } = await import("../consult/store");
  const konsultaOpen = await consultOpen().catch(() => false);

  // Owner, Dec 18 2026: the online konsulta happens here in the chat: chat or video, details, GCash first, then the
  // patient's messages go to Doc and Doc's answers come back here. A konsulta in progress takes every message.
  const { messengerKonsultaReply } = await import("../consult/messenger");
  const { plainTexts } = await import("../consult/messenger-flow");
  const konsulta = await messengerKonsultaReply(conversation.id, { text: input.text }, { start: konsultaOpen && isOnlineInquiry(input.text) });
  if (konsulta) {
    const texts = plainTexts(konsulta);
    for (const t of texts) await storeOutgoing(conversation.id, t, "BOT", {});
    return { texts, aiStatus: "konsulta" };
  }

  // Owner, Dec 7 2026: a question about online konsulta gets the clean online reply (price + short link), not the AI.
  if (konsultaOpen && isOnlineInquiry(input.text)) {
    const { consultFees, peso } = await import("../consult/payment");
    const fees = await consultFees();
    const text = renderOnlineReply(
      (await getSetting("onlineReplyText")) || SETTING_DEFAULTS.onlineReplyText,
      firstName,
      { chat: fees.chat ? peso(fees.chat) : "libre", video: peso(fees.video) },
      await shortKonsultaUrl(conversation.id),
    );
    await storeOutgoing(conversation.id, text, "BOT", {});
    return { texts: [text], aiStatus: "online_reply" };
  }
  // Owner, Dec 19 2026: the MAKATI / ONLINE answer gets the guided link reply for free; only the rest goes to the AI.
  if ((await getSetting("aiKeywordFirst")) !== "0" && (await getSetting("guideEnabled")) !== "0") {
    const keyword = await guidedReply(conversation.id, input.text, firstName, konsultaOpen, now, { choiceOnly: true });
    if (keyword) {
      for (const t of keyword) await storeOutgoing(conversation.id, t, "BOT", {});
      return { texts: keyword, aiStatus: "keyword" };
    }
  }

  let decision: AiDecision | null = null;
  let aiStatus = "ai_off";
  if (await aiEnabled()) {
    aiStatus = "ai";
    const [facts, history, examples, health] = await Promise.all([
      loadClinicFacts(), loadHistory(conversation.id), loadStyleExamples(), getSetting("aiHealthInquiries"),
    ]);
    decision = await decideAiReply(
      { text: input.text, facts: `${facts}\n\n${BOTCAKE_CHANNEL_NOTE}${(await getSetting("guideDocGreeting")) === "1" ? `\n\n${DOC_VOICE_NOTE}` : ""}`, history, firstName, examples, allowHealth: health === "1" },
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

  // Owner, Dec 10 2026: when the AI gives no answer, a guided chat that sounds like a person: greeting, a question,
  // 1 or 2 general facts, then Makati or online, then one link. Never for an urgent message.
  const scripted = !decision || (decision.action === "handoff" && !decision.reply);
  if (scripted && !decision?.urgent && (await getSetting("guideEnabled")) !== "0") {
    const guided = await guidedReply(conversation.id, input.text, firstName, konsultaOpen, now);
    if (guided) {
      for (const t of guided) await storeOutgoing(conversation.id, t, "BOT", {});
      return { texts: guided, aiStatus: `guide:${aiStatus}` };
    }
  }

  const handoffScript = (await db.script.findUnique({ where: { key: "doctor_handoff" } }))?.body ?? "Salamat po sa mensahe ninyo. Sasagutin po kayo ng aming staff sa lalong madaling panahon.";
  const body = firstName ? handoffScript : handoffScript.replace(/,?\s*\{first_name\}/g, "");
  const handoffText = renderScript(body, { first_name: firstName ?? "" }).replace("[link]", `${process.env.APP_URL ?? ""}/privacy`);
  const recent =
    conversation.needsDoctor && conversation.needsDoctorAt && now.getTime() - conversation.needsDoctorAt.getTime() < 12 * 60 * 60 * 1000
      ? { count: await db.message.count({ where: { conversationId: conversation.id, direction: "OUT" } }) }
      : null;
  const bookUrl = await shortBookingUrl(conversation.id);
  // When the konsulta happens in the chat, the offers say how to start it here instead of giving the link.
  const inChat = konsultaOpen && (await (await import("../consult/messenger")).konsultaInMessenger());
  const konsultaUrl = inChat ? KONSULTA_IN_CHAT_HINT : konsultaOpen ? await shortKonsultaUrl(conversation.id) : null;
  const links = { firstName, link: bookUrl, konsultaLink: konsultaUrl };
  const planInquiry = isPlanInquiry(input.text);
  let valueText: string | null = null;
  if (planInquiry) {
    const recentOut = await db.message.findMany({
      where: { conversationId: conversation.id, direction: "OUT" },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { textEnc: true },
    });
    const alreadySent = recentOut.some((m) => decrypt(m.textEnc).includes(VALUE_REPLY_MARK));
    valueText = await valueReply(links, alreadySent, now);
  }
  const times = decision && decision.action !== "handoff" ? await nextOpenTimes(now) : "";
  let fallbackText = renderFallback(fallbackTemplate(await getSetting("aiFallbackText")), firstName, bookUrl);
  // The owner's reply already offers online konsulta; the hint is only for a custom wording that doesn't.
  if (konsultaOpen && !/online/i.test(fallbackText)) fallbackText = `${fallbackText}\n\n${ONLINE_HINT}`;
  const { texts, byAi, flagDoctor } = botcakeTexts(decision, handoffText, bookUrl, recent, fallbackText, {
    valueText,
    waitingText: recent ? waitingAck(recent.count, links) : null,
    booking: { times, konsultaUrl },
    planInquiry,
  });

  for (const t of texts) await storeOutgoing(conversation.id, t, byAi ? "AI" : "BOT", {});
  if (flagDoctor) {
    await db.conversation.update({ where: { id: conversation.id }, data: { needsDoctor: true, needsDoctorAt: new Date() } });
    await notifyDoctor().catch(() => undefined);
  }
  return { texts, aiStatus };
}

/** The guided chat's next replies for this conversation, or null when it is done or can't help. */
async function guidedReply(
  conversationId: string,
  text: string,
  firstName: string | undefined,
  konsultaOpen: boolean,
  now: Date,
  opts: { choiceOnly?: boolean } = {},
): Promise<string[] | null> {
  const messages = await db.message.findMany({
    where: { conversationId },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { direction: true, textEnc: true },
  });
  const out = messages.filter((m) => m.direction === "OUT").map((m) => decrypt(m.textEnc));
  const patientText = messages.filter((m) => m.direction === "IN").map((m) => decrypt(m.textEnc)).join("\n");
  let stage = guideStage(out);
  if (opts.choiceOnly) {
    if (stage === "done" || !isChoiceKeyword(stage, text)) return null;
    stage = "choose";
  }
  // A chat that already had several replies before the guided chat existed skips the greeting.
  if (stage === "greet" && out.length >= 3) stage = "taste";
  // A Botcake keyword reply (sent by Botcake, so not stored here) already asked MAKATI or ONLINE: answer the choice.
  if (stage === "greet" && readChoice(text)) stage = "choose";
  if (stage === "done") return null;
  const bookUrl = await shortBookingUrl(conversationId);
  const { consultFees, peso } = await import("../consult/payment");
  const fees = await consultFees().catch(() => ({ chat: 500, video: 1000 }));
  const [docGreeting, docGreetingText, teamGreetingText, consultFee, times] = await Promise.all([
    getSetting("guideDocGreeting"),
    getSetting("guideDocGreetingText"),
    getSetting("guideTeamGreetingText"),
    consultFeeLabel().catch(() => ""),
    stage === "choose" ? nextOpenTimes(now) : Promise.resolve(""),
  ]);
  return guideTexts({
    stage,
    text,
    patientText,
    firstName,
    planInquiry: isPlanInquiry(text),
    docGreeting: docGreeting === "1",
    docGreetingText: docGreetingText || SETTING_DEFAULTS.guideDocGreetingText,
    teamGreetingText: teamGreetingText || SETTING_DEFAULTS.guideTeamGreetingText,
    consultFee,
    times,
    link: bookUrl,
    konsultaLink: konsultaOpen ? await shortKonsultaUrl(conversationId) : null,
    chatFee: fees.chat ? peso(fees.chat) : "libre",
    videoFee: peso(fees.video),
  });
}
