import { renderScript, unfilledBlanks } from "../scripts";
import type { OutMessage, QuickReply } from "./meta";
import { isEmergency, mentionsEr, mentionsSelfHarm, type AiDecision } from "./ai";

// Messenger conversation logic. Pure apart from the injected deps, so it can be unit-tested.
// Rules: never diagnose, recommend treatment or promise results. Anything medical goes to the doctor.

export type FlowState =
  | { step: "IDLE" }
  | { step: "CONSENT"; rescheduleId?: string }
  | { step: "PICK_TYPE"; rescheduleId?: string }
  | { step: "PICK_SLOT"; typeId: string; page: number; rescheduleId?: string }
  | { step: "ASK_NAME"; typeId: string; startAt: string; rescheduleId?: string }
  | { step: "ASK_MOBILE"; typeId: string; startAt: string; rescheduleId?: string }
  | { step: "ASK_EMAIL"; typeId: string; startAt: string; rescheduleId?: string };

export type Incoming = { text?: string; payload?: string };

export type Slot = { startAt: Date; label: string };

export type BotContext = {
  firstName: string;
  hasFullName: boolean;
  privacyConsent: boolean;
  mobile: string | null;
  email?: string | null;
  isNewConversation: boolean;
  /** Next BOOKED/CONFIRMED appointment, if any. */
  upcoming: { id: string; status: string; dateLabel: string; timeLabel: string } | null;
  /** Doctor was already notified recently, so don't repeat the hand-off reply. */
  recentlyHandedOff: boolean;
  scripts: Record<string, string>;
  consultationTypes: { id: string; name: string; feeLabel: string }[];
  privacyUrl: string;
  /** Booking form with a calendar (name, mobile, email, date). When set, "Mag-book" sends this link. */
  bookingUrl?: string | null;
  /** Online konsulta with the doctor's AI assistant. When set, the menu offers it. */
  consultUrl?: string | null;
  doctorName?: string;
  /** Owner, Dec 18 2026: the konsulta happens here in the chat, so offer to start it instead of sending the link. */
  konsultaInChat?: boolean;
};

export type BotDeps = {
  slots(typeId: string, page: number): Promise<{ slots: Slot[]; hasMore: boolean }>;
  book(input: { typeId: string; startAt: Date; rescheduleId?: string }): Promise<
    { ok: true; dateLabel: string; timeLabel: string } | { ok: false }
  >;
  confirmAppointment(id: string): Promise<void>;
  recordConsent(): Promise<void>;
  saveName(full: string): Promise<void>;
  saveMobile(mobile: string): Promise<void>;
  saveEmail?(email: string): Promise<void>;
  handoff(): Promise<void>;
  setStage(stage: "REPLIED" | "FEE_EXPLAINED"): Promise<void>;
  /**
   * AI reply for free text the scripts don't cover. Absent or returning null = AI off or failed,
   * and the bot falls back to handing the message to the doctor.
   */
  ai?(text: string): Promise<AiDecision | null>;
};

export type BotResult = { replies: OutMessage[]; state: FlowState };

export const MENU: QuickReply[] = [
  { title: "Paano ang consult?", payload: "MENU_HOW" },
  { title: "Magkano ang fee?", payload: "MENU_FEE" },
  { title: "Available schedule", payload: "MENU_SCHED" },
  { title: "Location", payload: "MENU_LOCATION" },
  { title: "Mag-book", payload: "MENU_BOOK" },
  { title: "Kausapin ang doktor", payload: "MENU_DOCTOR" },
];

/** The menu, plus "Online konsulta" when it is open. */
export function menu(ctx: Pick<BotContext, "consultUrl">): QuickReply[] {
  return ctx.consultUrl ? [...MENU, { title: "Online konsulta", payload: "MENU_CONSULT" }] : MENU;
}

export function consultReply(ctx: BotContext): BotResult {
  const doctor = ctx.doctorName || "ang doktor";
  if (ctx.konsultaInChat) {
    return {
      replies: [
        {
          text: `Puwede rin po kayong mag-online konsulta kay ${doctor} dito mismo sa Messenger, chat o video call. Pindutin lang po ang "Online konsulta" o i-reply ang ONLINE. 🩺`,
          quickReplies: [{ title: "🩺 Online konsulta", payload: "MENU_CONSULT" }, ...BACK_TO_MENU],
        },
      ],
      state: IDLE,
    };
  }
  return {
    replies: [
      {
        text: `Puwede po kayong mag-online konsulta kay ${doctor}, chat o video call. 3 hakbang lang: (1) ikuwento ang nararamdaman, (2) magbayad sa GCash, (3) si ${doctor} mismo ang sasagot at magbibigay ng e-reseta kung kailangan. Pindutin po ang button sa ibaba. 🩺`,
        button: { title: "🩺 Online konsulta", url: ctx.consultUrl! },
        quickReplies: BACK_TO_MENU,
      },
    ],
    state: IDLE,
  };
}

const IDLE: FlowState = { step: "IDLE" };

const INTENTS: [RegExp, string][] = [
  [/\b(resched|reschedule|ibang (araw|oras)|palitan|move)\b/i, "RESCHED"],
  [/\b(magkano|presyo|price|how much|fee|bayad|rate|cost)\b/i, "MENU_FEE"],
  [/\b(saan|where|location|address|lokasyon|parking|direksyon)\b/i, "MENU_LOCATION"],
  [/\b(mag-?book|book|booking|appointment|appt|magpa-?schedule|pa-?book|pa-?sched)\b/i, "MENU_BOOK"],
  [/\b(schedule|sched|available|bakante|open|clinic hours|oras)\b/i, "MENU_SCHED"],
  [/\b(paano|how does|process|proseso|ano ang mangyayari)\b/i, "MENU_HOW"],
  [/\b(online (konsulta|consult\w*)|teleconsult\w*|konsulta online)\b/i, "MENU_CONSULT"],
  [/\b(doktor|doctor|doc|dra?\.?)\b/i, "MENU_DOCTOR"],
  [/^(hi|hello|hey|good (morning|afternoon|evening)|magandang (umaga|hapon|gabi)|kumusta|musta|start|get started)\b/i, "GREETING"],
];

export function detectIntent(text: string): string | null {
  for (const [re, intent] of INTENTS) if (re.test(text.trim())) return intent;
  return null;
}

export function isConfirmation(text: string): boolean {
  return /^(ok|okay|oki|oo|opo|yes|yup|confirm(ed)?|sige|g|game|noted)\b/i.test(text.trim());
}

/** Normalize a Philippine mobile number to 09XXXXXXXXX, or null if invalid. */
export function normalizeEmail(input: string): string | null {
  const email = input.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email) && email.length <= 120 ? email : null;
}

function pendingOf(state: { typeId: string; startAt: string; rescheduleId?: string }): Pending {
  return { typeId: state.typeId, startAt: state.startAt, rescheduleId: state.rescheduleId };
}

const EMAIL_SKIP: QuickReply = { title: "Wala po akong email", payload: "EMAIL_SKIP" };

type Pending = { typeId: string; startAt: string; rescheduleId?: string };

/** Booking needs name, mobile and email (owner, Nov 19 2026). Ask for the next missing one, else book. */
async function askNextOrBook(ctx: BotContext, deps: BotDeps, next: Pending): Promise<BotResult> {
  if (next.rescheduleId) return finishBooking(ctx, deps, next);
  if (!ctx.hasFullName) {
    return { replies: [{ text: "Ano po ang inyong buong pangalan (first at last name)?" }], state: { step: "ASK_NAME", ...next } };
  }
  if (!ctx.mobile) {
    return { replies: [{ text: `Salamat po, ${ctx.firstName}! Ano po ang inyong mobile number? (hal. 0917 123 4567)` }], state: { step: "ASK_MOBILE", ...next } };
  }
  if (!ctx.email) {
    return {
      replies: [{ text: "Ano po ang inyong email address?", quickReplies: [EMAIL_SKIP] }],
      state: { step: "ASK_EMAIL", ...next },
    };
  }
  return finishBooking(ctx, deps, next);
}

export function normalizePhMobile(input: string): string | null {
  const digits = input.replace(/[\s\-().]/g, "");
  const m = digits.match(/^(?:\+?63|0)?(9\d{9})$/);
  return m ? `0${m[1]}` : null;
}

export function parseState(json: string | null | undefined): FlowState {
  if (!json) return IDLE;
  try {
    const s = JSON.parse(json) as FlowState;
    return s && typeof s.step === "string" ? s : IDLE;
  } catch {
    return IDLE;
  }
}

const INFO_QUESTIONS = {
  MENU_FEE: "Magkano po ang consultation?",
  MENU_LOCATION: "Saan po kayo located?",
  MENU_HOW: "Paano po ang consultation ninyo?",
} as const;
const INFO_SCRIPTS: Record<keyof typeof INFO_QUESTIONS, string[]> = {
  MENU_FEE: ["fee"],
  MENU_LOCATION: ["location"],
  MENU_HOW: ["approach", "first_consult"],
};

function script(ctx: BotContext, key: string, extra: Record<string, string> = {}) {
  return renderScript(ctx.scripts[key] ?? "", { first_name: ctx.firstName, ...extra }).replace("[link]", ctx.privacyUrl);
}

export const CLINIC_INVITE = "Mas mainam po na personal kayong makita ng doktor dito sa clinic para matingnan nang buo. Sabihin lang po kung gusto ninyong mag-book. 😊";
export const URGENT_LINE = "Sinabihan na po namin agad ang doktor at staff.";
// National Center for Mental Health crisis hotline (24/7). Kept for self-harm messages only.
export const CRISIS_LINE = "Kung kailangan po ninyo ng makakausap ngayon, bukas 24/7 ang NCMH Crisis Hotline: 1553.";

/**
 * The "passed to the doctor" reply, from the clinic's doctor_handoff script.
 * The owner asked (Dec 5 2026) that it never mention the ER: any such sentence in the saved script is dropped,
 * and the patient is invited to the clinic instead (or told staff were alerted, for an urgent message).
 */
export function handoffText(scriptBody: string, opts: { urgent?: boolean; selfHarm?: boolean } = {}): string {
  const sentences = scriptBody.split(/(?<=[.!?])\s+/).filter((s) => s.trim() && !mentionsEr(s));
  const base = sentences.join(" ").trim() || "Salamat po sa pagbahagi. Ipapasa po namin ito sa doktor at siya mismo ang sasagot.";
  if (opts.selfHarm) return `${base} ${URGENT_LINE} ${CRISIS_LINE}`;
  if (opts.urgent) return `${base} ${URGENT_LINE}`;
  return `${base} ${CLINIC_INVITE}`;
}

function doctorHandoff(ctx: BotContext, opts: { urgent?: boolean; selfHarm?: boolean } = {}) {
  return handoffText(script(ctx, "doctor_handoff"), opts);
}

const BACK_TO_MENU: QuickReply[] = [{ title: "Bumalik sa menu", payload: "MENU" }];

// The bot adds no privacy notice of its own: the owner chose to drop it from the chat (Nov 19 2026, after being told
// about the Data Privacy Act). The /privacy page stays up, and a script may still link it with [link].
export async function handleMessage(ctx: BotContext, state: FlowState, input: Incoming, deps: BotDeps): Promise<BotResult> {
  const text = input.text?.trim() ?? "";
  const payload = input.payload ?? "";

  if (payload === "CANCEL_FLOW" || payload === "MENU") {
    return { replies: [{ text: "Sige po. Ano pa po ang maitutulong namin?", quickReplies: menu(ctx) }], state: IDLE };
  }

  // Booking flow steps take precedence over free text.
  if (state.step !== "IDLE") {
    const r = await continueFlow(ctx, state, input, deps);
    if (r) return r;
  }

  // Reply to a reminder.
  if (!payload && ctx.upcoming && ctx.upcoming.status === "BOOKED" && isConfirmation(text)) {
    await deps.confirmAppointment(ctx.upcoming.id);
    return {
      replies: [{ text: `Salamat po, ${ctx.firstName}! Confirmed na ang inyong appointment sa ${ctx.upcoming.dateLabel}, ${ctx.upcoming.timeLabel}. Kita-kits po!` }],
      state: IDLE,
    };
  }

  let intent = payload || (text ? detectIntent(text) : null);
  if (intent === "RESCHED" && !ctx.upcoming) intent = "MENU_BOOK";

  // Fee, location and "how it works": when the AI is on, it answers typed questions (so what the owner taught it in
  // "Turuan ang AI" is used), and also button taps whose script still has unfilled [blanks].
  if (deps.ai && intent && intent in INFO_QUESTIONS) {
    const keys = INFO_SCRIPTS[intent as keyof typeof INFO_QUESTIONS];
    const hasBlanks = keys.some((k) => unfilledBlanks(script(ctx, k)).length > 0);
    if ((text && !payload) || hasBlanks) {
      const decision = await deps.ai(text && !payload ? text : INFO_QUESTIONS[intent as keyof typeof INFO_QUESTIONS]);
      if (decision?.reply) return aiResult(ctx, decision, deps);
    }
  }

  // Free text the scripts don't understand: let the AI answer general clinic questions, if it is on.
  if (!intent && text && !payload && deps.ai) {
    const decision = await deps.ai(text);
    if (decision) return aiResult(ctx, decision, deps);
  }

  if (ctx.isNewConversation && (!intent || intent === "GREETING")) {
    // First contact: greet, privacy notice, menu. Free text is also flagged for the doctor if it isn't a simple greeting.
    if (text && !intent) await deps.handoff();
    await deps.setStage("REPLIED");
    return { replies: [{ text: script(ctx, "first_reply"), quickReplies: menu(ctx) }], state: IDLE };
  }

  switch (intent) {
    case "GREETING":
      await deps.setStage("REPLIED");
      return { replies: [{ text: `Hi ${ctx.firstName}! Ano po ang maitutulong namin?`, quickReplies: menu(ctx) }], state: IDLE };
    case "MENU_HOW":
      await deps.setStage("REPLIED");
      return {
        replies: [{ text: script(ctx, "approach") }, { text: script(ctx, "first_consult"), quickReplies: menu(ctx) }],
        state: IDLE,
      };
    case "MENU_FEE":
      await deps.setStage("FEE_EXPLAINED");
      return { replies: [{ text: script(ctx, "fee"), quickReplies: menu(ctx) }], state: IDLE };
    case "MENU_LOCATION":
      await deps.setStage("REPLIED");
      return { replies: [{ text: script(ctx, "location"), quickReplies: menu(ctx) }], state: IDLE };
    case "MENU_SCHED":
    case "MENU_BOOK":
      await deps.setStage(intent === "MENU_SCHED" ? "FEE_EXPLAINED" : "REPLIED");
      return startBooking(ctx, deps);
    case "RESCHED":
      return startBooking(ctx, deps, ctx.upcoming!.id);
    case "CONSENT_YES":
    case "CONSENT_NO":
      return continueFlow(ctx, { step: "CONSENT" }, input, deps) as Promise<BotResult>;
    case "MENU_CONSULT":
      if (ctx.consultUrl) return consultReply(ctx);
      await deps.handoff();
      return { replies: [{ text: doctorHandoff(ctx), quickReplies: menu(ctx) }], state: IDLE };
    case "MENU_DOCTOR":
      await deps.handoff();
      return {
        replies: [{ text: `Sige po, ${ctx.firstName}. Naipasa ko na po sa doktor at siya mismo ang sasagot dito sa lalong madaling panahon.` }],
        state: IDLE,
      };
    default:
      // Unknown free text: could be a symptom or complaint. Never answer medically; hand off to the doctor.
      await deps.handoff();
      if (ctx.recentlyHandedOff) return { replies: [], state: IDLE };
      {
        const flags = { urgent: isEmergency(text), selfHarm: mentionsSelfHarm(text) };
        if (ctx.consultUrl) return { replies: [{ text: doctorHandoff(ctx, flags) }, ...consultReply(ctx).replies], state: IDLE };
        return { replies: [{ text: doctorHandoff(ctx, flags), quickReplies: menu(ctx) }], state: IDLE };
      }
  }
}

async function aiResult(ctx: BotContext, decision: AiDecision, deps: BotDeps): Promise<BotResult> {
  // Health inquiry answered by the AI: the doctor still sees it in the inbox.
  if (decision.notifyDoctor && decision.action !== "handoff") await deps.handoff();
  if (decision.action === "handoff") {
    await deps.handoff();
    if (ctx.isNewConversation && !decision.reply) {
      await deps.setStage("REPLIED");
      return { replies: [{ text: script(ctx, "first_reply"), quickReplies: menu(ctx) }], state: IDLE };
    }
    if (ctx.recentlyHandedOff) return { replies: [], state: IDLE };
    return { replies: [{ text: decision.reply || doctorHandoff(ctx, decision), quickReplies: menu(ctx), byAi: Boolean(decision.reply) }], state: IDLE };
  }
  if (decision.action === "book") {
    await deps.setStage("REPLIED");
    const booking = await startBooking(ctx, deps);
    return { replies: [{ text: decision.reply, byAi: true }, ...booking.replies], state: booking.state };
  }
  await deps.setStage(/₱|\bphp\b|pesos?\b/i.test(decision.reply) ? "FEE_EXPLAINED" : "REPLIED");
  return { replies: [{ text: decision.reply, quickReplies: menu(ctx), byAi: true }], state: IDLE };
}

export const BOOKING_LINK_TEXT =
  "Pindutin lang po ang button sa ibaba. Doon po kayo pipili ng petsa at oras sa calendar at ilalagay ang inyong pangalan, mobile number at email. 😊";

async function startBooking(ctx: BotContext, deps: BotDeps, rescheduleId?: string): Promise<BotResult> {
  // New bookings use the form with a calendar: one step, and far-off dates are easy to reach (owner, Nov 23 2026).
  if (!rescheduleId && ctx.bookingUrl) {
    return {
      replies: [{ text: BOOKING_LINK_TEXT, button: { title: "📅 Pumili ng petsa", url: ctx.bookingUrl }, quickReplies: BACK_TO_MENU }],
      state: IDLE,
    };
  }
  // No "Sang-ayon po ba kayo?" step (owner asked to drop it, Nov 18 2026).
  return askType(ctx, deps, rescheduleId);
}

async function askType(ctx: BotContext, deps: BotDeps, rescheduleId?: string): Promise<BotResult> {
  if (ctx.consultationTypes.length === 1) return askSlot(ctx, deps, ctx.consultationTypes[0].id, 0, rescheduleId);
  return {
    replies: [
      {
        text: `Anong klase po ng consultation?\n${ctx.consultationTypes.map((t) => `• ${t.name} (${t.feeLabel})`).join("\n")}`,
        quickReplies: [...ctx.consultationTypes.map((t) => ({ title: t.name, payload: `TYPE:${t.id}` })), ...BACK_TO_MENU],
      },
    ],
    state: { step: "PICK_TYPE", rescheduleId },
  };
}

async function askSlot(ctx: BotContext, deps: BotDeps, typeId: string, page: number, rescheduleId?: string): Promise<BotResult> {
  const { slots, hasMore } = await deps.slots(typeId, page);
  if (slots.length === 0) {
    await deps.handoff();
    return {
      replies: [{ text: "Pasensya na po, wala pong bakanteng oras sa mga susunod na araw. Ipapaalam ko po sa doktor para matulungan kayo.", quickReplies: menu(ctx) }],
      state: IDLE,
    };
  }
  return {
    replies: [
      {
        text: "Pumili po ng oras na pinaka-convenient sa inyo:",
        quickReplies: [
          ...slots.map((s) => ({ title: s.label, payload: `SLOT:${s.startAt.toISOString()}` })),
          ...(hasMore ? [{ title: "Iba pang oras", payload: `MORE:${page + 1}` }] : []),
          { title: "Kanselahin", payload: "CANCEL_FLOW" },
        ],
      },
    ],
    state: { step: "PICK_SLOT", typeId, page, rescheduleId },
  };
}

async function finishBooking(
  ctx: BotContext,
  deps: BotDeps,
  s: { typeId: string; startAt: string; rescheduleId?: string },
): Promise<BotResult> {
  const result = await deps.book({ typeId: s.typeId, startAt: new Date(s.startAt), rescheduleId: s.rescheduleId });
  if (!result.ok) {
    const again = await askSlot(ctx, deps, s.typeId, 0, s.rescheduleId);
    return { replies: [{ text: "Pasensya na po, may nauna nang nag-book sa oras na iyon." }, ...again.replies], state: again.state };
  }
  return {
    replies: [{ text: script(ctx, "booking_confirm", { date: result.dateLabel, time: result.timeLabel }) }],
    state: IDLE,
  };
}

async function continueFlow(ctx: BotContext, state: FlowState, input: Incoming, deps: BotDeps): Promise<BotResult | null> {
  const text = input.text?.trim() ?? "";
  const payload = input.payload ?? "";

  switch (state.step) {
    case "CONSENT":
      if (payload === "CONSENT_YES" || (!payload && isConfirmation(text))) {
        await deps.recordConsent();
        return askType({ ...ctx, privacyConsent: true }, deps, state.rescheduleId);
      }
      if (payload === "CONSENT_NO") {
        return {
          replies: [{ text: "Okay lang po. Kung may tanong pa kayo, nandito lang po kami.", quickReplies: menu(ctx) }],
          state: IDLE,
        };
      }
      return null;
    case "PICK_TYPE":
      if (payload.startsWith("TYPE:")) return askSlot(ctx, deps, payload.slice(5), 0, state.rescheduleId);
      return null;
    case "PICK_SLOT":
      if (payload.startsWith("MORE:")) return askSlot(ctx, deps, state.typeId, Number(payload.slice(5)) || 0, state.rescheduleId);
      if (payload.startsWith("SLOT:")) {
        const next = { typeId: state.typeId, startAt: payload.slice(5), rescheduleId: state.rescheduleId };
        return askNextOrBook(ctx, deps, next);
      }
      return null;
    case "ASK_NAME":
      if (text && !payload) {
        if (text.length < 2 || text.length > 80) return { replies: [{ text: "Paki-type po ang inyong buong pangalan." }], state };
        await deps.saveName(text);
        const first = text.split(/\s+/)[0];
        return askNextOrBook({ ...ctx, firstName: first, hasFullName: true }, deps, pendingOf(state));
      }
      return null;
    case "ASK_MOBILE":
      if (text && !payload) {
        const mobile = normalizePhMobile(text);
        if (!mobile) {
          return { replies: [{ text: "Mukhang hindi tama ang number. Paki-type po ulit (hal. 0917 123 4567)." }], state };
        }
        await deps.saveMobile(mobile);
        // The name was already asked in this booking; a one-word name is accepted.
        return askNextOrBook({ ...ctx, hasFullName: true, mobile }, deps, pendingOf(state));
      }
      return null;
    case "ASK_EMAIL":
      // Email is the last question: name and mobile were already asked in this booking.
      if (payload === "EMAIL_SKIP") return finishBooking(ctx, deps, pendingOf(state));
      if (text && !payload) {
        const email = normalizeEmail(text);
        if (!email) {
          return { replies: [{ text: "Mukhang hindi tama ang email. Paki-type po ulit (hal. juan@gmail.com).", quickReplies: [EMAIL_SKIP] }], state };
        }
        await deps.saveEmail?.(email);
        return finishBooking(ctx, deps, pendingOf(state));
      }
      return null;
    default:
      return null;
  }
}
