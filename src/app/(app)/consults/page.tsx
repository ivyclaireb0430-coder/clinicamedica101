import Link from "next/link";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { formatDateTime } from "@/lib/time";
import { getSetting } from "@/lib/settings";
import { CONSULT_STATUS_LABELS, FOLLOW_UP_WHERE } from "@/lib/consult/store";
import { EmptyState, PageHeader } from "@/components/ui";
import type { Prisma } from "@prisma/client";
import { replyClockStart, replyDueFrom, replyTiming, type ReplyTiming } from "@/lib/consult/schedule";
import { PAYMENT_TONE, chatPaidWhere, chatUnpaidWhere, payFirst, type PaymentStatus } from "@/lib/consult/payment";

/** One badge for the konsulta's GCash payments: the least settled one wins. */
function PayBadge({ statuses }: { statuses: string[] }) {
  const order: PaymentStatus[] = ["REJECTED", "PENDING", "UNPAID", "CONFIRMED", "WAIVED"];
  const worst = order.find((o) => statuses.includes(o)) ?? "UNPAID";
  const label: Record<PaymentStatus, string> = { REJECTED: "💳 Payment rejected", PENDING: "💳 Check GCash", UNPAID: "💳 Not paid", CONFIRMED: "💳 Paid", WAIVED: "💳 Free" };
  return <span className={`badge ${PAYMENT_TONE[worst]}`}>{label[worst]}</span>;
}

/** By when Doc promised the reply: red once it is late. */
function DueBadge({ start, timing, now }: { start: Date | null; timing: ReplyTiming; now: Date }) {
  if (!start) return null;
  const due = replyDueFrom(start, timing);
  const late = due < now;
  return <span className={`badge ${late ? "bg-red-100 text-red-800" : "bg-slate-100 text-slate-700"}`}>⏰ {late ? "Overdue: " : "Reply by "}{formatDateTime(due)}</span>;
}

type Tab = { key: string; label: string; where: Prisma.ConsultSessionWhereInput };

/** With pay-first on, sent konsulta are split: paid ones are Doc's, unpaid ones wait for GCash. */
function tabsFor(payFirstOn: boolean): Tab[] {
  return [
    { key: "review", label: "For Doc", where: payFirstOn ? { status: "SUBMITTED", ...chatPaidWhere } : { status: "SUBMITTED" } },
    ...(payFirstOn ? [{ key: "unpaid", label: "Awaiting payment", where: { status: "SUBMITTED", ...chatUnpaidWhere } }] : []),
    { key: "emergency", label: "Emergency", where: { status: "EMERGENCY", closedAt: null } },
    { key: "followup", label: "Patient added info", where: FOLLOW_UP_WHERE },
    // A patient who asked for a video call (at sending, or later from chat only) and still has no times from Doc.
    { key: "video", label: "📹 Wants video call", where: { status: { in: ["SUBMITTED", "SENT"] }, wantsVideo: true, videoStatus: null } },
    { key: "active", label: "Still with AI", where: { status: "ACTIVE" } },
    { key: "done", label: "Answered, still open", where: { status: "SENT" } },
    { key: "closed", label: "Closed", where: { status: "CLOSED" } },
  ];
}

const TONE: Record<string, string> = {
  SUBMITTED: "bg-amber-100 text-amber-800",
  EMERGENCY: "bg-red-100 text-red-800",
  ACTIVE: "bg-sky-100 text-sky-800",
  SENT: "bg-emerald-100 text-emerald-800",
  CLOSED: "bg-slate-100 text-slate-700",
};

export default async function ConsultsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requirePermission("consult:review");
  const { tab: tabKey } = await searchParams;
  const payFirstOn = await payFirst();
  const TABS = tabsFor(payFirstOn);
  const tab = TABS.find((t) => t.key === tabKey) ?? TABS[0];
  const [sessions, counts, enabled] = await Promise.all([
    db.consultSession.findMany({ where: tab.where, orderBy: { lastMessageAt: "desc" }, take: 200, include: { payments: { select: { kind: true, status: true, reviewedAt: true } } } }),
    Promise.all(TABS.map((t) => db.consultSession.count({ where: t.where }))),
    getSetting("consultEnabled"),
  ]);
  const timing = await replyTiming();
  const now = new Date();

  return (
    <>
      <PageHeader
        title="Online consults"
        subtitle={enabled === "1" ? "Open to patients" : "Not open to patients yet (Settings → Online consults)"}
        action={
          <div className="flex gap-2">
            <Link href="/consults/train" className="btn-secondary">Train Doc AI</Link>
            <Link href="/settings/konsulta" className="btn-secondary">Settings</Link>
          </div>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t, i) => (
          <Link key={t.key} href={`/consults?tab=${t.key}`} className={t.key === tab.key ? "btn" : "btn-secondary"}>
            {t.label} · {counts[i]}
          </Link>
        ))}
      </div>
      {tab.key === "unpaid" && (
        <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          They finished chatting with the AI but payment is not confirmed yet. They move to <b>For Doc</b> (and Doc gets an email) once the GCash payment is confirmed in{" "}
          <Link className="underline" href="/billing?tab=konsulta">Billing → Consult GCash</Link>.
        </p>
      )}
      {sessions.length === 0 ? (
        <EmptyState>{tab.key === "review" ? "Nothing waiting for Doc's review. 🎉" : tab.key === "unpaid" ? "No one waiting on payment." : tab.key === "followup" ? "No new info from patients." : "Nothing here yet."}</EmptyState>
      ) : (
        <ul className="space-y-2">
          {sessions.map((s) => (
            <li key={s.id}>
              <Link href={`/consults/${s.id}`} className="card flex items-center justify-between gap-3 p-3 hover:border-brand-500">
                <div className="min-w-0">
                  <div className="font-medium">{s.firstName} {s.lastName}</div>
                  <div className="muted text-xs">
                    {formatDateTime(s.submittedAt ?? s.lastMessageAt)} · {s.channel === "MESSENGER" ? "from Messenger" : "website"}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap justify-end gap-1">
                  {s.newInfoAt && <span className="badge bg-amber-100 text-amber-800">📝 Added info</span>}
                  {s.wantsVideo && !s.videoStatus && <span className="badge bg-sky-100 text-sky-800">📹 Wants video call</span>}
                  {s.videoStatus === "CONFIRMED" && s.videoAt && s.videoAt > now && <span className="badge bg-sky-100 text-sky-800">📹 {formatDateTime(s.videoAt)}</span>}
                  {s.videoStatus === "PROPOSED" && <span className="badge bg-sky-100 text-sky-800">📹 Waiting for patient to pick</span>}
                  {s.videoStatus === "DECLINED" && <span className="badge bg-amber-100 text-amber-800">📹 Asking for other times</span>}
                  <DueBadge start={replyClockStart(s, s.payments, payFirstOn)} timing={timing} now={now} />
                  {s.payments.length > 0 && <PayBadge statuses={s.payments.map((p) => p.status)} />}
                  {tab.key !== "unpaid" && <span className={`badge ${TONE[s.status] ?? ""}`}>{CONSULT_STATUS_LABELS[s.status] ?? s.status}</span>}
                </div>
              </Link>
              {(s.status === "SUBMITTED" || s.status === "SENT") && (
                <div className="mt-1 flex gap-3 text-xs font-semibold">
                  <Link href={`/consults/${s.id}#reseta`} className="text-brand-700 underline">📷 Upload prescription</Link>
                  {s.videoStatus === "CONFIRMED" && s.videoKind === "MESSENGER" && s.videoAt && s.videoAt.getTime() + 2 * 3_600_000 > now.getTime() && (
                    <Link href={`/consults/${s.id}#tawag`} className="text-sky-700 underline">📹 Call on Messenger</Link>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
