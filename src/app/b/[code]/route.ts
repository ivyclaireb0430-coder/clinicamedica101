import { db } from "@/lib/db";
import { bookingToken } from "@/lib/messenger/booking-link";
import { markLinkOpened } from "@/lib/chat-funnel";

// Short booking link from a plain-text chat (Botcake), e.g. app.clinicamedica101.org/b/x7Kq2m9aPz (Owner, Dec 7 2026).
// It opens the chat's own booking calendar with a fresh signed link, so it never goes stale.
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const base = (process.env.APP_URL ?? new URL(req.url).origin).replace(/\/$/, "");
  const conv = /^[A-Za-z0-9]{6,20}$/.test(code) ? await db.conversation.findUnique({ where: { bookCode: code }, select: { id: true } }) : null;
  const token = conv ? bookingToken(conv.id) : null;
  if (conv) await markLinkOpened(conv.id);
  return Response.redirect(token ? `${base}/book/${token}` : `${base}/start#form`, 302);
}
