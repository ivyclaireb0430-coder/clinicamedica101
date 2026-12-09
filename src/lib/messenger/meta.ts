import { createHmac, timingSafeEqual } from "node:crypto";

// Thin client for the Meta Messenger Platform (Send API + webhook signature).
// Docs checked Oct 2026: CONFIRMED_EVENT_UPDATE / ACCOUNT_UPDATE / POST_PURCHASE_UPDATE tags were retired
// on Feb 10, 2026. Outside the 24-hour window, appointment reminders go out as UTILITY template messages
// (needs the page_utility_messaging permission and an approved template), or HUMAN_AGENT for manual replies.

export const WINDOW_MS = 24 * 60 * 60 * 1000;
export const HUMAN_AGENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export type QuickReply = { title: string; payload: string };
export type OutMessage = {
  text: string;
  quickReplies?: QuickReply[];
  /** written by the AI (shown as "AI reply" in the inbox) */
  byAi?: boolean;
  /** A button under the text that opens a web page, e.g. the booking form. */
  button?: { title: string; url: string };
};

/** The Send API "message" object: plain text, or a button template when there is a link button. */
export function messageBody(msg: OutMessage) {
  const quick = msg.quickReplies?.length ? { quick_replies: toQuickReplies(msg.quickReplies) } : {};
  if (msg.button) {
    return {
      attachment: {
        type: "template",
        payload: {
          template_type: "button",
          text: msg.text.slice(0, 640),
          buttons: [{ type: "web_url", url: msg.button.url, title: msg.button.title.slice(0, 20), webview_height_ratio: "full" }],
        },
      },
      ...quick,
    };
  }
  return { text: msg.text.slice(0, 1999), ...quick };
}

function graphBase() {
  return `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || "v25.0"}`;
}

export function messengerConfigured(): boolean {
  return Boolean(process.env.META_PAGE_ID && process.env.META_PAGE_ACCESS_TOKEN && process.env.META_APP_SECRET);
}

/** Verify X-Hub-Signature-256 so only Meta can call the webhook. */
export function verifySignature(rawBody: string, header: string | null, appSecret = process.env.META_APP_SECRET): boolean {
  if (!header || !appSecret || !header.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  const given = header.slice("sha256=".length);
  return given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

export function withinWindow(lastUserMessageAt: Date | null | undefined, now = new Date(), windowMs = WINDOW_MS): boolean {
  return Boolean(lastUserMessageAt && now.getTime() - lastUserMessageAt.getTime() < windowMs);
}

/** Quick reply titles are limited to 20 characters and 13 options. */
export function toQuickReplies(replies: QuickReply[]) {
  return replies.slice(0, 13).map((r) => ({ content_type: "text", title: r.title.slice(0, 20), payload: r.payload }));
}

async function post(path: string, body: unknown): Promise<{ message_id?: string; error?: string }> {
  let res: Response;
  try {
    res = await fetch(`${graphBase()}${path}?access_token=${encodeURIComponent(process.env.META_PAGE_ACCESS_TOKEN ?? "")}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (err) {
    return { error: `Network error: ${(err as Error).message}` };
  }
  const json = (await res.json().catch(() => ({}))) as {
    message_id?: string;
    error?: { message?: string; code?: number; error_subcode?: number };
  };
  if (!res.ok) {
    const e = json.error;
    const codes = e?.code ? ` (code ${e.code}${e.error_subcode ? `, subcode ${e.error_subcode}` : ""})` : "";
    const error = `Meta ${res.status}${codes}: ${e?.message ?? "unknown error"}`;
    // Shows up in the server log (docker compose logs app) so a failed send is never silent.
    console.error(`Messenger send failed ${path}: ${error}`);
    return { error };
  }
  return { message_id: json.message_id };
}

/**
 * Plain-language reason (Tagalog) for a failed Send API call, from the error text that post() makes.
 * Codes: https://developers.facebook.com/docs/messenger-platform/error-codes
 */
export function explainSendError(error: string | null | undefined): string {
  const e = error ?? "";
  const code = Number(/code (\d+)/.exec(e)?.[1] ?? NaN);
  const sub = Number(/subcode (\d+)/.exec(e)?.[1] ?? NaN);
  const has = (re: RegExp) => re.test(e);
  if (has(/not configured/i))
    return "Hindi pa naka-set ang Facebook keys (Page ID, Page access token, App Secret). Ilagay sa Settings → Messenger.";
  if (has(/^Network error/i)) return "Hindi maabot ng server ang Facebook. Subukan ulit mamaya; kung tuloy-tuloy, tingnan ang internet ng server.";
  if (code === 190 || has(/access token|session has expired/i))
    return "Expired o mali na ang Page access token. Gumawa ng bagong Page access token sa Meta at i-save sa Settings → Messenger.";
  if (sub === 2018300 || sub === 2534037 || has(/thread owner|another app|controls the thread/i))
    return "Ibang app (hal. Botcake) ang may hawak ng chat na ito, kaya ayaw ng Meta na mag-send ang app. Sumagot muna sa Botcake o sa Meta Business Suite inbox, o gawing Primary Receiver ang app sa Page settings → Advanced messaging.";
  if (sub === 2018278 || sub === 2534022 || has(/outside (of )?(the )?allowed window/i))
    return "Lampas na sa oras na pinapayagan ng Meta para mag-reply (24 oras, o 7 araw para sa personal na reply). Tawagan o i-text na lang ang pasyente.";
  if (code === 551 || sub === 1545041 || sub === 2018108 || has(/isn't available|not available|block/i))
    return "Hindi tumatanggap ng message ang pasyente ngayon (naka-block ang Page o na-deactivate ang account).";
  if (code === 200 || code === 10 || sub === 2018028 || code === 199 || has(/permission|development|tester|reviewed/i))
    return "Wala pang pahintulot ang app na mag-message sa mga pasyente. Habang hindi pa approved ng Meta ang “pages_messaging” (App Review) at hindi pa Live ang app, sa admin/tester lang ng app nakakapag-send.";
  if (code === 4 || has(/request limit/i)) return "Sobrang dami ng send sa ngayon (limit ng Meta). Subukan ulit pagkalipas ng ilang minuto.";
  if (sub === 2018001 || has(/no matching user/i)) return "Hindi makita ng Meta ang pasyenteng ito para sa Page na naka-connect. Baka ibang Page ang naka-set sa Settings → Messenger.";
  return "Hindi tinanggap ng Meta ang message. Tingnan ang detalye sa ibaba.";
}

export async function sendText(
  psid: string,
  msg: OutMessage,
  mode: "RESPONSE" | "HUMAN_AGENT" = "RESPONSE",
): Promise<{ message_id?: string; error?: string }> {
  if (!messengerConfigured()) return { error: "Messenger is not configured" };
  return post(`/${process.env.META_PAGE_ID}/messages`, {
    recipient: { id: psid },
    messaging_type: mode === "HUMAN_AGENT" ? "MESSAGE_TAG" : "RESPONSE",
    ...(mode === "HUMAN_AGENT" ? { tag: "HUMAN_AGENT" } : {}),
    message: messageBody(msg),
  });
}

/** Private reply to a comment on a Page post or ad: opens a Messenger chat with the commenter. One per comment, within 7 days. */
export async function sendPrivateReply(commentId: string, text: string): Promise<{ recipientId?: string; message_id?: string; error?: string }> {
  if (!messengerConfigured()) return { error: "Messenger is not configured" };
  let res: Response;
  try {
    res = await fetch(`${graphBase()}/${process.env.META_PAGE_ID}/messages?access_token=${encodeURIComponent(process.env.META_PAGE_ACCESS_TOKEN ?? "")}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipient: { comment_id: commentId }, message: { text: text.slice(0, 1999) } }),
    });
  } catch (err) {
    return { error: `Network error: ${(err as Error).message}` };
  }
  const json = (await res.json().catch(() => ({}))) as { recipient_id?: string; message_id?: string; error?: { message?: string } };
  if (!res.ok) return { error: `Meta ${res.status}: ${json.error?.message ?? "unknown error"}` };
  return { recipientId: json.recipient_id, message_id: json.message_id };
}

export const WEBHOOK_FIELDS = "messages,messaging_postbacks,messaging_referrals,message_echoes";

/** (Re)subscribe this app to the Page's Messenger webhook events. Uses pages_manage_metadata. */
export async function subscribePageWebhooks(): Promise<{ error?: string }> {
  if (!messengerConfigured()) return { error: "Messenger is not configured" };
  const r = await post(`/${process.env.META_PAGE_ID}/subscribed_apps`, { subscribed_fields: WEBHOOK_FIELDS });
  return r.error ? { error: r.error } : {};
}

/** Public reply under a comment (needs pages_manage_engagement). */
export async function replyToComment(commentId: string, text: string): Promise<{ error?: string }> {
  if (!messengerConfigured()) return { error: "Messenger is not configured" };
  const r = await post(`/${commentId}/comments`, { message: text.slice(0, 1000) });
  return r.error ? { error: r.error } : {};
}

/** Approved UTILITY template with positional params, e.g. {{1}} first name, {{2}} date, {{3}} time. */
export async function sendUtilityTemplate(psid: string, templateName: string, language: string, params: string[]) {
  if (!messengerConfigured()) return { error: "Messenger is not configured" };
  return post(`/${process.env.META_PAGE_ID}/messages`, {
    recipient: { id: psid },
    messaging_type: "UTILITY",
    message: {
      template: {
        name: templateName,
        language: { code: language },
        components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }],
      },
    },
  });
}

export const REMINDER_TEMPLATE_BODY =
  "Hi {{1}}, paalala po ng inyong appointment sa Clinica Medica 101 sa {{2}}, {{3}}. Paki-reply ng OK para i-confirm, o RESCHED kung kailangang palitan. Salamat po.";

/** One-time setup: create the reminder template on the Page. Meta approves utility templates within seconds. */
export async function createReminderTemplate(name: string, language: string) {
  if (!messengerConfigured()) return { error: "Messenger is not configured" };
  const res = await fetch(
    `${graphBase()}/${process.env.META_PAGE_ID}/message_templates?access_token=${encodeURIComponent(process.env.META_PAGE_ACCESS_TOKEN ?? "")}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        language,
        category: "UTILITY",
        components: [
          { type: "BODY", text: REMINDER_TEMPLATE_BODY, example: { body_text: [["Ana", "Thu, Nov 5", "10:00 AM"]] } },
        ],
      }),
    },
  );
  const json = (await res.json().catch(() => ({}))) as { id?: string; status?: string; error?: { message?: string } };
  return res.ok ? { id: json.id, status: json.status } : { error: json.error?.message ?? `Meta ${res.status}` };
}

export async function fetchProfile(psid: string): Promise<{ firstName?: string; lastName?: string }> {
  if (!messengerConfigured()) return {};
  try {
    const res = await fetch(
      `${graphBase()}/${psid}?fields=first_name,last_name&access_token=${encodeURIComponent(process.env.META_PAGE_ACCESS_TOKEN ?? "")}`,
    );
    if (!res.ok) return {};
    const json = (await res.json()) as { first_name?: string; last_name?: string };
    return { firstName: json.first_name, lastName: json.last_name };
  } catch {
    return {};
  }
}

export type PageThreadMessage = { fromPage: boolean; text: string; at: Date };
export type PageThread = { participantNames: string[]; messages: PageThreadMessage[] };

/**
 * Past Messenger conversations of the Page (newest conversations first), each with its messages oldest first.
 * Used once in a while to collect example replies for the AI. Needs pages_messaging on the Page token.
 */
export async function fetchPageThreads(maxThreads = 200, messagesPerThread = 25): Promise<{ threads: PageThread[]; error?: string }> {
  if (!messengerConfigured()) return { threads: [], error: "Messenger is not configured" };
  const pageId = process.env.META_PAGE_ID!;
  const fields = `participants,messages.limit(${messagesPerThread}){message,from,created_time}`;
  let url: string | null =
    `${graphBase()}/${pageId}/conversations?platform=messenger&limit=25&fields=${encodeURIComponent(fields)}` +
    `&access_token=${encodeURIComponent(process.env.META_PAGE_ACCESS_TOKEN ?? "")}`;
  const threads: PageThread[] = [];
  type Raw = {
    data?: {
      participants?: { data?: { id: string; name?: string }[] };
      messages?: { data?: { message?: string; from?: { id?: string }; created_time?: string }[] };
    }[];
    paging?: { next?: string };
    error?: { message?: string };
  };
  while (url && threads.length < maxThreads) {
    let json: Raw;
    try {
      const res = await fetch(url);
      json = (await res.json()) as Raw;
      if (!res.ok) return { threads, error: `Meta ${res.status}: ${json.error?.message ?? "unknown error"}` };
    } catch (err) {
      return { threads, error: `Network error: ${(err as Error).message}` };
    }
    for (const c of json.data ?? []) {
      threads.push({
        participantNames: (c.participants?.data ?? []).filter((p) => p.id !== pageId && p.name).map((p) => p.name!),
        messages: (c.messages?.data ?? [])
          .filter((m) => m.message)
          .map((m) => ({ fromPage: m.from?.id === pageId, text: m.message!, at: new Date(m.created_time ?? 0) }))
          .reverse(),
      });
    }
    url = json.paging?.next ?? null;
  }
  return { threads };
}
