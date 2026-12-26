import { db } from "./db";
import { decrypt } from "./crypto";
import { addDays, manilaToUtc } from "./time";
import { GUIDE_MARK } from "./messenger/guide";

// Owner, Dec 20 2026: "kulang parin ang conversion ng leads ko". To fix it we need to see where Messenger leads stop:
// after the first question, after "MAKATI o ONLINE", after the link, or before the link was opened.

/** Count one opening of a chat's short booking or konsulta link. Never fails the redirect. */
export async function markLinkOpened(conversationId: string): Promise<void> {
  try {
    await db.conversation.update({ where: { id: conversationId }, data: { linkOpens: { increment: 1 } } });
    await db.conversation.updateMany({ where: { id: conversationId, linkOpenedAt: null }, data: { linkOpenedAt: new Date() } });
  } catch {
    // tracking only
  }
}

export type DropOffKey = "no_reply" | "after_first_question" | "after_choice_question" | "after_link" | "after_other_reply";

export const DROP_OFF_LABELS: Record<DropOffKey, string> = {
  no_reply: "Walang sagot sa huling message ng pasyente",
  after_first_question: "Huminto pagkatapos ng unang tanong (concern)",
  after_choice_question: "Huminto pagkatapos ng \"MAKATI o ONLINE\"",
  after_link: "Huminto pagkatapos makatanggap ng link",
  after_other_reply: "Huminto pagkatapos ng ibang sagot ng bot/AI",
};

const LINK = /\/(b|k)\/[A-Za-z0-9]{6,20}|\/start\/|\/konsulta/;

/** Where a chat that didn't convert stopped, from its last message. Pure, for tests. */
export function dropOffOf(last: { direction: string; text: string } | undefined): DropOffKey {
  if (!last || last.direction === "IN") return "no_reply";
  if (LINK.test(last.text)) return "after_link";
  if (last.text.includes(GUIDE_MARK.taste)) return "after_choice_question";
  if (last.text.includes(GUIDE_MARK.greet)) return "after_first_question";
  return "after_other_reply";
}

export type ChatFunnel = {
  chats: number;
  repliedAgain: number;
  gotLink: number;
  openedLink: number;
  converted: number;
  dropOff: { key: DropOffKey; label: string; count: number }[];
};

/** Messenger chats that started between start and end (Manila dates, end inclusive). */
export async function chatFunnel(start: string, end: string): Promise<ChatFunnel> {
  const convs = await db.conversation.findMany({
    where: { createdAt: { gte: manilaToUtc(start, "00:00"), lt: manilaToUtc(addDays(end, 1), "00:00") } },
    select: {
      id: true,
      linkOpenedAt: true,
      lead: { select: { appointments: { select: { status: true } }, consults: { select: { id: true } } } },
      messages: { orderBy: { createdAt: "asc" }, select: { direction: true, textEnc: true } },
    },
  });
  const f: ChatFunnel = { chats: 0, repliedAgain: 0, gotLink: 0, openedLink: 0, converted: 0, dropOff: [] };
  const drops = new Map<DropOffKey, number>();
  for (const c of convs) {
    const msgs = c.messages.map((m) => {
      let text = "";
      try {
        text = decrypt(m.textEnc);
      } catch {
        // unreadable: counts as no text
      }
      return { direction: m.direction, text };
    });
    if (!msgs.some((m) => m.direction === "IN")) continue;
    f.chats++;
    if (msgs.filter((m) => m.direction === "IN").length >= 2) f.repliedAgain++;
    if (msgs.some((m) => m.direction === "OUT" && LINK.test(m.text))) f.gotLink++;
    if (c.linkOpenedAt) f.openedLink++;
    const converted = c.lead.appointments.some((a) => a.status !== "CANCELLED") || c.lead.consults.length > 0;
    if (converted) f.converted++;
    else {
      const key = dropOffOf(msgs[msgs.length - 1]);
      drops.set(key, (drops.get(key) ?? 0) + 1);
    }
  }
  f.dropOff = (Object.keys(DROP_OFF_LABELS) as DropOffKey[])
    .map((key) => ({ key, label: DROP_OFF_LABELS[key], count: drops.get(key) ?? 0 }))
    .filter((d) => d.count > 0)
    .sort((a, b) => b.count - a.count);
  return f;
}
