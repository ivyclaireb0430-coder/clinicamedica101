import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { CHANNELS } from "@/lib/constants";
import { BackLink, PageHeader } from "@/components/ui";
import Link from "next/link";
import { addDays, addMonths, formatMonth, formatPhp, manilaToUtc, startOfMonth, startOfWeek, todayManila } from "@/lib/time";
import { affiliateTotals } from "@/lib/affiliate";
import { createCampaign, saveCampaignCommission, saveCampaignStat } from "../actions";

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<{ week?: string; month?: string; saved?: string }> }) {
  await requirePermission("settings:manage");
  const sp = await searchParams;
  const week = startOfWeek(sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? sp.week : todayManila());
  const campaigns = await db.campaign.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { leads: true, consults: true } }, stats: { where: { weekStart: week } } },
  });
  // Paid online konsulta per campaign (GCash confirmed), and the affiliate's commission: this month and all time.
  const month = startOfMonth(sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? `${sp.month}-01` : todayManila());
  const paid = await db.consultPayment.findMany({
    where: { status: "CONFIRMED", session: { campaignId: { not: null } } },
    select: { sessionId: true, amountPhp: true, reviewedAt: true, updatedAt: true, session: { select: { campaignId: true } } },
  });
  const rows = paid.map((p) => ({ sessionId: p.sessionId, campaignId: p.session.campaignId!, amountPhp: p.amountPhp, paidAt: p.reviewedAt ?? p.updatedAt }));
  const pctOf = new Map(campaigns.map((c) => [c.id, c.commissionPct]));
  const allTime = affiliateTotals(rows, pctOf);
  const thisMonth = affiliateTotals(rows, pctOf, { from: manilaToUtc(month, "00:00"), to: manilaToUtc(addMonths(month, 1), "00:00") });
  const zero = { count: 0, php: 0, commission: 0 };
  const page = process.env.FB_PAGE_USERNAME || "YourPageName";
  const appUrl = process.env.APP_URL ?? "";
  return (
    <>
      <BackLink href="/settings" label="More" />
      <PageHeader title="Campaigns & tracking links" subtitle="Use the m.me link (Messenger), the landing page link or the online consult link in a post, reel or ad, or give it to an affiliate, so every inquiry is tagged to that campaign." />
      <form action={createCampaign} className="card mb-4 grid gap-2 sm:grid-cols-5">
        <input name="name" className="input" placeholder="Campaign name" required />
        <select name="channel" className="input">
          {CHANNELS.map((c) => (
            <option key={c.key} value={c.key}>{c.label}</option>
          ))}
        </select>
        <input name="trackingCode" className="input" placeholder="code e.g. reel-headache" required />
        <input name="commissionPct" className="input" type="number" min={0} max={100} placeholder="Affiliate commission % (optional)" />
        <button className="btn">Add campaign</button>
      </form>
      {sp.saved && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Views/likes saved.</p>}
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="muted">Online consult commission for</span>
        <Link href={`/settings/campaigns?month=${addMonths(month, -1).slice(0, 7)}&week=${week}`} className="btn-secondary">←</Link>
        <b>{formatMonth(month)}</b>
        <Link href={`/settings/campaigns?month=${addMonths(month, 1).slice(0, 7)}&week=${week}`} className="btn-secondary">→</Link>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="muted">Views/likes for week of</span>
        <Link href={`/settings/campaigns?week=${addDays(week, -7)}&month=${month.slice(0, 7)}`} className="btn-secondary">←</Link>
        <b>{week}</b>
        <Link href={`/settings/campaigns?week=${addDays(week, 7)}&month=${month.slice(0, 7)}`} className="btn-secondary">→</Link>
      </div>
      <ul className="space-y-2">
        {campaigns.map((c) => (
          <li key={c.id} className="card text-sm">
            <div className="flex justify-between gap-2">
              <b>{c.name}</b>
              <span className="flex flex-wrap justify-end gap-1">
                <span className="badge">{c._count.leads} leads</span>
                <span className="badge">{c._count.consults} consults</span>
              </span>
            </div>
            <span className="muted text-xs">Messenger</span>
            <code className="block break-all text-xs text-slate-600">https://m.me/{page}?ref={c.trackingCode}</code>
            <span className="muted text-xs">Landing page</span>
            <code className="block break-all text-xs text-slate-600">{appUrl}/start?c={c.trackingCode}</code>
            <span className="muted text-xs">Online consult (affiliate / referral link)</span>
            <code className="block break-all text-xs text-slate-600">{appUrl}/konsulta?c={c.trackingCode}</code>
            {(c._count.consults > 0 || c.commissionPct) && (
              <div className="mt-2 rounded-lg bg-slate-50 p-2 text-xs">
                <b>Paid online consults</b>
                {[
                  { label: formatMonth(month), t: thisMonth.get(c.id) ?? zero },
                  { label: "All time", t: allTime.get(c.id) ?? zero },
                ].map(({ label, t }) => (
                  <div key={label} className="flex flex-wrap justify-between gap-2">
                    <span>{label}</span>
                    <span>
                      {t.count} paid · {formatPhp(t.php)}
                      {c.commissionPct ? <b> · commission {formatPhp(t.commission)} ({c.commissionPct}%)</b> : null}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <form action={saveCampaignCommission.bind(null, c.id)} className="mt-2 flex flex-wrap items-end gap-2">
              <label><span className="label">Affiliate commission %</span><input className="input w-28" name="commissionPct" type="number" min={0} max={100} placeholder="none" defaultValue={c.commissionPct ?? ""} /></label>
              <button className="btn-secondary">Save</button>
            </form>
            <form action={saveCampaignStat.bind(null, c.id, week)} className="mt-2 flex flex-wrap items-end gap-2">
              <label><span className="label">Views</span><input className="input w-28" name="views" type="number" min={0} defaultValue={c.stats[0]?.views ?? ""} /></label>
              <label><span className="label">Likes</span><input className="input w-28" name="likes" type="number" min={0} defaultValue={c.stats[0]?.likes ?? ""} /></label>
              <button className="btn-secondary">Save</button>
            </form>
          </li>
        ))}
      </ul>
    </>
  );
}
