import type { OutMessage, QuickReply } from "../messenger/meta";

// Owner, Dec 18 2026: the online konsulta happens inside Messenger. In the chat the patient picks chat or video call,
// gives their details, and pays in GCash before the konsulta starts. Then everything they send in the chat goes to Doc,
// and Doc's answers come back in the same chat. Pure apart from the injected deps, so it can be unit-tested.
// Works with plain text only (Botcake shows no buttons), and adds quick replies where the chat can show them.

export type KonsultaChoice = "CHAT" | "VIDEO";

type Draft = { choice: KonsultaChoice; videoAt?: string; name?: string; mobile?: string; concern?: string };

export type KonsultaState =
  | { step: "CHOOSE" }
  | { step: "TIME"; options: string[] } // ISO start times offered for the video call
  | ({ step: "NAME" } & Draft)
  | ({ step: "MOBILE" } & Draft)
  | ({ step: "CONCERN" } & Draft)
  | ({ step: "CONSENT" } & Draft)
  | { step: "OPEN"; sessionId: string }; // the konsulta exists: pay first, then the chat goes to Doc

export type KonsultaInput = { text?: string; payload?: string; imageUrl?: string };

export type KonsultaCtx = {
  doctorName: string;
  firstName?: string;
  hasFullName: boolean;
  mobile: string | null;
  fees: { chat: number; video: number };
  privacyUrl: string;
  gcash: { name: string; number: string; qrUrl: string | null };
  /** The CM Konsulta app / web page stays available (Owner, Dec 18 2026): offered as the other way to do the konsulta. */
  appUrl?: string | null;
};

export type CreatedKonsulta = { sessionId: string; amount: number; emergency: boolean; videoTaken?: boolean };

export type PaymentView = { due: number; waiting: boolean; settled: boolean };

export type KonsultaDeps = {
  /** Open video call times (ISO), soonest first. */
  videoTimes(): Promise<string[]>;
  createKonsulta(draft: Required<Pick<Draft, "choice" | "concern">> & Draft): Promise<CreatedKonsulta>;
  /** Payment still due for this konsulta, and whether the patient already sent proof that staff are checking. */
  payment(sessionId: string): Promise<PaymentView>;
  /** The patient sent a GCash reference no. and/or a screenshot. */
  submitPayment(sessionId: string, proof: { reference: string | null; imageUrl?: string }): Promise<boolean>;
  /** A picture the patient sent after paying (e.g. lab results): saved for Doc. */
  addFileForDoctor(sessionId: string, imageUrl: string): Promise<void>;
  /** A message from the patient for Doc. Returns whether it looks like an emergency. */
  addForDoctor(sessionId: string, text: string): Promise<{ emergency: boolean }>;
  /** The konsulta is still open in this chat (not closed, not an emergency). */
  sessionOpen(sessionId: string): Promise<boolean>;
  /** Doc's answers, payment updates and the like not yet shown in this chat. Marks them shown. */
  pendingUpdates(sessionId: string): Promise<string[]>;
  /** When the last "naipasa kay Doc" acknowledgement went out (to not repeat it on every message). */
  lastAck(sessionId: string): Promise<Date | null>;
  markAck(sessionId: string): Promise<void>;
};

export type KonsultaResult = { replies: OutMessage[]; state: KonsultaState | null };

export const KONSULTA_PAYLOAD = { CHAT: "KONSULTA_CHAT", VIDEO: "KONSULTA_VIDEO", CANCEL: "KONSULTA_CANCEL", OTHER_TIME: "KONSULTA_OTHER_TIME", YES: "KONSULTA_YES" } as const;

const CANCEL_QR: QuickReply = { title: "Huwag na muna", payload: KONSULTA_PAYLOAD.CANCEL };
const ACK_EVERY_MS = 15 * 60 * 1000;
const MAX_TIMES = 4;

export function peso(n: number): string {
  return `₱${n.toLocaleString("en-PH")}`;
}

/** "CHAT" / "VIDEO" from a tap or a typed reply ("chat lang po", "video call", "1", "2"). */
export function readKonsultaChoice(input: KonsultaInput): KonsultaChoice | null {
  if (input.payload === KONSULTA_PAYLOAD.CHAT) return "CHAT";
  if (input.payload === KONSULTA_PAYLOAD.VIDEO) return "VIDEO";
  const t = (input.text ?? "").trim().toLowerCase();
  if (!t || t.length > 60) return null;
  if (/\b(video|vid|vcall|videocall|video ?call|tawag|call)\b/.test(t) || /^2\b/.test(t)) return "VIDEO";
  if (/\b(chat|text|message|type|sulat)\b/.test(t) || /^1\b/.test(t)) return "CHAT";
  return null;
}

export function isCancel(input: KonsultaInput): boolean {
  if (input.payload === KONSULTA_PAYLOAD.CANCEL || input.payload === "MENU" || input.payload === "CANCEL_FLOW") return true;
  return /^(cancel|stop|huwag na( muna)?( po)?|wag na( muna)?( po)?|ayoko na|hindi na( po)?( muna)?|exit|menu)\W*$/i.test((input.text ?? "").trim());
}

export function isYes(input: KonsultaInput): boolean {
  if (input.payload === KONSULTA_PAYLOAD.YES) return true;
  return /^(oo|opo|oho|yes|yup|yep|sige|ok|okay|okey|payag|agree|i agree|g|go)\b/i.test((input.text ?? "").trim());
}

/** A GCash reference no. typed anywhere in the message (13 digits, spaces or dashes allowed). */
export function findGcashRef(text: string): string | null {
  const m = text.match(/(?<!\d)(\d[\d\s-]{7,24}\d)(?!\d)/g) ?? [];
  for (const raw of m) {
    const digits = raw.replace(/[\s-]/g, "");
    // A mobile number (09XXXXXXXXX / 639XXXXXXXXX) is not a reference no.
    if (/^(0|63)9\d{9}$/.test(digits)) continue;
    if (/^\d{8,20}$/.test(digits)) return digits;
  }
  return null;
}

export function normalizeMobile(input: string): string | null {
  const digits = input.replace(/[\s\-().]/g, "");
  const m = digits.match(/(?:\+?63|0)?(9\d{9})/);
  return m ? `0${m[1]}` : null;
}

const timeFmt = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
export function timeLabel(iso: string): string {
  return timeFmt.format(new Date(iso)).replace(/\s+/g, " ");
}

/** The first message: chat or video call, with the prices. */
export function chooseText(ctx: KonsultaCtx): OutMessage {
  const name = ctx.firstName ? `, ${ctx.firstName}` : "";
  const chat = ctx.fees.chat ? peso(ctx.fees.chat) : "libre";
  return {
    text:
      `Puwede po ang online konsulta kay ${ctx.doctorName} dito mismo sa Messenger${name} 🩺 Hindi na kailangang mag-download o magbukas ng link.\n\n` +
      `💬 CHAT (${chat}): dito sa chat kayo magkukuwento, at dito rin sasagot si ${ctx.doctorName}, kasama ang e-reseta kung kailangan.\n` +
      `📹 VIDEO CALL (${peso(ctx.fees.video)}): tatawagan kayo ni ${ctx.doctorName} dito sa Messenger sa oras na pipiliin ninyo.\n\n` +
      `💳 Sa GCash po ang bayad, bago magsimula ang konsulta.\n\nAlin po ang gusto ninyo? I-reply lang po ang CHAT o VIDEO.` +
      (ctx.appUrl ? `\n\n📲 Mas gusto po ba sa CM Konsulta app? Puwede rin po dito: ${ctx.appUrl}` : ""),
    quickReplies: [
      { title: `💬 Chat (${chat})`.slice(0, 20), payload: KONSULTA_PAYLOAD.CHAT },
      { title: `📹 Video (${peso(ctx.fees.video)})`.slice(0, 20), payload: KONSULTA_PAYLOAD.VIDEO },
      CANCEL_QR,
    ],
  };
}

function timesText(options: string[], doctorName: string): OutMessage {
  const lines = options.map((iso, i) => `${i + 1}️⃣ ${timeLabel(iso)}`).join("\n");
  return {
    text: `Video call po 📹 Ito po ang mga bakanteng oras ni ${doctorName}:\n${lines}\n\nI-reply lang po ang numero ng oras na gusto ninyo (hal. 1). Kung wala pong puwede, i-reply ang IBA at si ${doctorName} ang mag-aalok ng ibang oras.`,
    quickReplies: [
      ...options.map((iso, i) => ({ title: `${i + 1}) ${timeLabel(iso)}`.slice(0, 20), payload: `KONSULTA_TIME:${i}` })),
      { title: "Ibang oras", payload: KONSULTA_PAYLOAD.OTHER_TIME },
    ],
  };
}

function readTimePick(input: KonsultaInput, options: string[]): number | "other" | null {
  if (input.payload === KONSULTA_PAYLOAD.OTHER_TIME) return "other";
  const p = input.payload?.match(/^KONSULTA_TIME:(\d+)$/);
  if (p) return Number(p[1]) < options.length ? Number(p[1]) : null;
  const t = (input.text ?? "").trim().toLowerCase();
  if (/^(iba|ibang oras|wala|none|other)\b/.test(t)) return "other";
  const n = t.match(/^#?\s*(\d)\b/);
  if (n && Number(n[1]) >= 1 && Number(n[1]) <= options.length) return Number(n[1]) - 1;
  return null;
}

/** Next detail to ask, else the consent question. */
function askNext(ctx: KonsultaCtx, d: Draft): KonsultaResult {
  if (!d.name && !ctx.hasFullName) {
    return { replies: [{ text: "Ano po ang inyong buong pangalan (first at last name)?", quickReplies: [CANCEL_QR] }], state: { step: "NAME", ...d } };
  }
  if (!d.mobile && !ctx.mobile) {
    return { replies: [{ text: "Ano po ang inyong mobile number? (hal. 0917 123 4567) Dito po namin kayo ite-text kung kailangan.", quickReplies: [CANCEL_QR] }], state: { step: "MOBILE", ...d } };
  }
  if (!d.concern) {
    return {
      replies: [{ text: `Ikuwento po nang maikli kay ${ctx.doctorName} ang inyong nararamdaman: ano po, gaano na katagal, at may iniinom na ba kayong gamot? Puwede rin pong mag-send ng picture ng lab results mamaya.` }],
      state: { step: "CONCERN", ...d },
    };
  }
  return {
    replies: [
      {
        text:
          `Huling tanong po bago ang bayad: pumapayag po ba kayo sa Privacy Notice (${ctx.privacyUrl})? Gagamitin lang ng clinic ang inyong impormasyon para sa konsultang ito, ` +
          `si ${ctx.doctorName} lang ang magbibigay ng assessment at reseta, at alam ninyong hindi ito para sa emergency.\n\nI-reply lang po ang OO kung payag kayo.`,
        quickReplies: [{ title: "Oo, payag ako", payload: KONSULTA_PAYLOAD.YES }, CANCEL_QR],
      },
    ],
    state: { step: "CONSENT", ...d },
  };
}

/** The GCash payment request. */
export function payText(ctx: KonsultaCtx, amount: number, opts: { again?: boolean } = {}): OutMessage {
  const where = [
    ctx.gcash.number ? `📱 GCash: ${ctx.gcash.number}` : "",
    ctx.gcash.name ? `👤 Pangalan: ${ctx.gcash.name}` : "",
    ctx.gcash.qrUrl ? `🔳 QR: ${ctx.gcash.qrUrl}` : "",
  ].filter(Boolean);
  const lead = opts.again
    ? "Para po ma-check namin ang bayad, paki-send po dito ang screenshot ng GCash receipt o ang reference no. Kung hindi pa po nakakabayad, ito po ang detalye:"
    : "Salamat po! 🙏 Bago po magsimula ang konsulta, paki-bayad muna sa GCash:";
  return {
    text:
      `${lead}\n\n💰 Halaga: ${peso(amount)}\n${where.join("\n")}\n\n` +
      `Pagkabayad, i-send po dito ang screenshot ng GCash receipt o i-type ang reference no. (13 digits). Pagka-check ng bayad, sisimulan na ni ${ctx.doctorName} ang inyong konsulta.`,
    quickReplies: [CANCEL_QR],
  };
}

export function emergencyText(doctorName: string): string {
  return `Mukhang kailangan po ninyo ng agarang tulong. Pumunta po agad sa pinakamalapit na emergency room o tumawag sa 911. Hindi po ito puwedeng hintayin sa online konsulta. Sinabihan na po namin si ${doctorName}.`;
}

/** Start the Messenger konsulta: the chat-or-video question. */
export function startKonsulta(ctx: KonsultaCtx): KonsultaResult {
  return { replies: [chooseText(ctx)], state: { step: "CHOOSE" } };
}

/** One patient message while a Messenger konsulta is in progress. Null = not handled here (back to the usual bot). */
export async function stepKonsulta(ctx: KonsultaCtx, state: KonsultaState, input: KonsultaInput, deps: KonsultaDeps): Promise<KonsultaResult | null> {
  const text = (input.text ?? "").trim();

  if (state.step !== "OPEN" && isCancel(input)) {
    return { replies: [{ text: "Sige po. Nandito lang po kami kapag handa na kayo. I-reply lang po ang ONLINE para magsimula ulit. 😊" }], state: null };
  }

  switch (state.step) {
    case "CHOOSE": {
      const choice = readKonsultaChoice(input);
      if (!choice) {
        if (text.length > 60) return null; // a question or story, not an answer: let the usual reply handle it
        return { replies: [{ ...chooseText(ctx), text: "Pasensya na po, hindi ko po nakuha. I-reply lang po ang CHAT o VIDEO. 😊" }], state };
      }
      if (choice === "CHAT") return askNext(ctx, { choice });
      const options = (await deps.videoTimes()).slice(0, MAX_TIMES);
      if (!options.length) return askNext(ctx, { choice }); // Doc offers a time later
      return { replies: [timesText(options, ctx.doctorName)], state: { step: "TIME", options } };
    }
    case "TIME": {
      const pick = readTimePick(input, state.options);
      if (pick === null) return { replies: [timesText(state.options, ctx.doctorName)], state };
      if (pick === "other") {
        const r = askNext(ctx, { choice: "VIDEO" });
        return { ...r, replies: [{ text: `Sige po, si ${ctx.doctorName} ang mag-aalok ng ibang oras dito sa chat.` }, ...r.replies] };
      }
      const r = askNext(ctx, { choice: "VIDEO", videoAt: state.options[pick] });
      return { ...r, replies: [{ text: `Noted po: video call sa ${timeLabel(state.options[pick])} ✅` }, ...r.replies] };
    }
    case "NAME": {
      const name = text.replace(/\s+/g, " ");
      if (name.split(" ").length < 2 || name.length > 120 || /\d/.test(name)) {
        return { replies: [{ text: "Paki-type po ang buong pangalan (first at last name), hal. Maria Santos.", quickReplies: [CANCEL_QR] }], state };
      }
      const { step: _s, ...d } = state;
      return askNext(ctx, { ...d, name });
    }
    case "MOBILE": {
      const mobile = normalizeMobile(text);
      if (!mobile) return { replies: [{ text: "Paki-check po ang mobile number (hal. 0917 123 4567).", quickReplies: [CANCEL_QR] }], state };
      const { step: _s, ...d } = state;
      return askNext(ctx, { ...d, mobile });
    }
    case "CONCERN": {
      if (text.length < 3) return { replies: [{ text: "Ikuwento lang po nang maikli ang inyong nararamdaman. 😊" }], state };
      const { step: _s, ...d } = state;
      return askNext(ctx, { ...d, concern: text.slice(0, 2000) });
    }
    case "CONSENT": {
      if (!isYes(input)) {
        return { replies: [{ text: "Para po matuloy ang konsulta, kailangan po ang inyong pahintulot. I-reply lang po ang OO, o \"huwag na\" kung hindi muna.", quickReplies: [{ title: "Oo, payag ako", payload: KONSULTA_PAYLOAD.YES }, CANCEL_QR] }], state };
      }
      const { step: _s, ...d } = state;
      const created = await deps.createKonsulta({ ...d, concern: d.concern ?? "" });
      if (created.emergency) return { replies: [{ text: emergencyText(ctx.doctorName) }], state: null };
      const pre: OutMessage[] = created.videoTaken ? [{ text: `Pasensya na po, may nauna na sa oras na iyon. Si ${ctx.doctorName} na po ang mag-aalok ng ibang oras dito sa chat.` }] : [];
      const open: KonsultaState = { step: "OPEN", sessionId: created.sessionId };
      if (created.amount <= 0) {
        return { replies: [...pre, { text: `Salamat po! ✅ Naipasa na po kay ${ctx.doctorName}. Puwede pa po kayong mag-send dito ng dagdag na kuwento o picture ng lab results, at dito rin po siya sasagot.` }], state: open };
      }
      return { replies: [...pre, payText(ctx, created.amount)], state: open };
    }
    case "OPEN":
      return stepOpen(ctx, state, input, deps);
  }
}

async function stepOpen(ctx: KonsultaCtx, state: { step: "OPEN"; sessionId: string }, input: KonsultaInput, deps: KonsultaDeps): Promise<KonsultaResult | null> {
  const id = state.sessionId;
  if (!(await deps.sessionOpen(id))) return null; // closed by Doc: the usual bot answers from now on
  const updates = (await deps.pendingUpdates(id)).map((text) => ({ text }));
  const text = (input.text ?? "").trim();
  const pay = await deps.payment(id);

  // Pay first: until the patient sends proof, the chat asks for the payment (and never passes messages to Doc).
  if (pay.due > 0 && !pay.waiting && !pay.settled) {
    const reference = text ? findGcashRef(text) : null;
    if (reference || input.imageUrl) {
      await deps.submitPayment(id, { reference, imageUrl: input.imageUrl });
      return {
        replies: [...updates, { text: `Salamat po! 🙏 Natanggap na po namin ang ${input.imageUrl ? "screenshot" : `reference no. ${reference}`}. Iche-check po ito ng staff, at sasabihan namin kayo dito pagka-confirm. Habang naghihintay, puwede na po kayong mag-send dito ng dagdag na kuwento o picture ng lab results para kay ${ctx.doctorName}.` }],
        state,
      };
    }
    if (isCancel(input)) {
      return { replies: [...updates, { text: "Sige po. Kapag handa na po kayong magbayad, i-send lang dito ang screenshot o reference no. at itutuloy natin ang konsulta. 😊" }], state };
    }
    if (text) {
      const { emergency } = await deps.addForDoctor(id, text);
      if (emergency) return { replies: [...updates, { text: emergencyText(ctx.doctorName) }], state: null };
    }
    return { replies: [...updates, payText(ctx, pay.due, { again: true })], state };
  }

  // Paid (or proof sent): the chat is the konsulta. Everything goes to Doc.
  if (input.imageUrl) await deps.addFileForDoctor(id, input.imageUrl);
  // "ok po", "salamat": stays in the clinic inbox, but doesn't flag the konsulta for Doc.
  if (text && isSmallTalk(text)) return { replies: updates, state };
  if (text) {
    const { emergency } = await deps.addForDoctor(id, text);
    if (emergency) return { replies: [...updates, { text: emergencyText(ctx.doctorName) }], state: null };
  }
  const last = await deps.lastAck(id);
  if (updates.length || (last && Date.now() - last.getTime() < ACK_EVERY_MS)) return { replies: updates, state };
  await deps.markAck(id);
  return { replies: [{ text: `Naipasa ko na po kay ${ctx.doctorName} ✅ Dito rin po siya sasagot sa chat.` }], state };
}

export function isSmallTalk(text: string): boolean {
  return /^(ok(ay|i|ey)?|sige|noted|salamat|thank(s| you)|ty|hello|hi|hey|good (morning|afternoon|evening)|magandang (umaga|hapon|gabi))( po| doc| dok| doc irene)*[\s.!😊🙏👍❤️]*$/i.test(text.trim());
}

/** Plain text for chats that can't show buttons or quick replies (Botcake). */
export function plainTexts(replies: OutMessage[]): string[] {
  return replies.map((r) => (r.button ? `${r.text}\n${r.button.url}` : r.text)).filter((t) => t.trim());
}
