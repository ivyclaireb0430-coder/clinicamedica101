import Link from "next/link";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { getSetting } from "@/lib/settings";
import { addDays, manilaToUtc, todayManila } from "@/lib/time";
import { landingVisits } from "@/lib/funnel-db";
import { LANDING_PAGES, LANDING_PAGE_LABELS, pagePath } from "@/lib/landing-content";
import { BackLink, PageHeader } from "@/components/ui";
import { saveLandingSettings } from "../actions";

const KEYS = [
  "landingEnabled", "landingHeadline", "landingSubheadline", "landingOffer", "landingPromoName", "landingPromoOldPrice", "landingPromoPrice", "landingPromoDesc", "landingBenefits", "landingFaq",
  "landingCta", "landingFeeNote", "landingShowFees", "landingShowTestimonials", "landingDoctorName", "landingDoctorTitle", "landingDoctorBio",
  "landingDoctorBioEn", "landingPromoDescEn", "landingFeeNoteEn", "clinicPhone", "clinicHours", "clinicHoursEn",
] as const;

export default async function LandingSettings({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  await requirePermission("settings:manage");
  const sp = await searchParams;
  const v = Object.fromEntries(await Promise.all(KEYS.map(async (k) => [k, await getSetting(k)] as const))) as Record<(typeof KEYS)[number], string>;
  const today = todayManila();
  const from = addDays(today, -29);
  const [visits, byPageLeads, campaigns] = await Promise.all([
    landingVisits(from, today),
    db.lead.groupBy({ by: ["landingPage"], where: { source: "WEBSITE", firstContactAt: { gte: manilaToUtc(from, "00:00") } }, _count: true }),
    db.campaign.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, name: true, trackingCode: true } }),
  ]);
  const appUrl = process.env.APP_URL ?? "";
  const leadsFor = (page: string) => byPageLeads.find((r) => (r.landingPage ?? "start") === page)?._count ?? 0;
  const inquiries = byPageLeads.reduce((s, r) => s + r._count, 0);

  return (
    <>
      <BackLink href="/settings" label="More" />
      <PageHeader
        title="Landing page (sales funnel)"
        subtitle="The public page people land on from ads. Every form goes into Leads as a New inquiry."
        action={<Link href="/start" target="_blank" className="btn-secondary">View page ↗</Link>}
      />
      {sp.saved && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Saved.</p>}

      <section className="card mb-4 text-sm">
        <h2>Last 30 days</h2>
        <p className="mt-1">
          <b>{visits.total}</b> page visits → <b>{inquiries}</b> web form inquiries
          {visits.total > 0 && <> (<b>{Math.round((inquiries / visits.total) * 100)}%</b> conversion)</>}
        </p>
        <table className="mt-3 w-full text-left text-sm">
          <thead className="text-xs text-slate-500"><tr><th className="py-1">Page</th><th className="text-right">Visits</th><th className="text-right">Inquiries</th><th className="text-right">Conversion</th></tr></thead>
          <tbody>
            {LANDING_PAGES.map((p) => {
              const vis = visits.byPage.get(p) ?? 0;
              const inq = leadsFor(p);
              return (
                <tr key={p} className="border-t border-slate-100">
                  <td className="py-1.5"><Link href={pagePath(p)} target="_blank" className="text-brand-700 hover:underline">{LANDING_PAGE_LABELS[p]}</Link></td>
                  <td className="text-right">{vis}</td>
                  <td className="text-right">{inq}</td>
                  <td className="text-right">{vis > 0 ? `${Math.round((inq / vis) * 100)}%` : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted mt-2 text-xs">The full funnel per campaign (booked, consulted, revenue) is on the Dashboard.</p>
      </section>

      <section className="card mb-4 space-y-2 text-sm">
        <h2>Links for ads</h2>
        <p className="muted">Use the campaign link in the ad to see which ad each patient came from.</p>
        <div className="space-y-1">
          {LANDING_PAGES.map((p) => (
            <div key={p}><span className="label">{LANDING_PAGE_LABELS[p]}</span><code className="block break-all text-xs">{appUrl}{pagePath(p)}</code></div>
          ))}
        </div>
        {campaigns.length > 0 && (
          <p className="pt-2">
            For a campaign, add <code>?c=&lt;tracking code&gt;</code> to the end of the link. For example:{" "}
            <code className="break-all text-xs">{appUrl}/start/vector-scan?c={campaigns[0].trackingCode}</code>. Codes:{" "}
            {campaigns.map((c) => <span key={c.id} className="badge mr-1">{c.trackingCode}</span>)}
          </p>
        )}
        <p className="muted text-xs">
          In Facebook Ads Manager, you can also put it in URL parameters: <code>utm_campaign=&lt;tracking code&gt;</code>. Create a
          new campaign in <Link href="/settings/campaigns" className="text-brand-700 underline">Campaigns & tracking links</Link>.
          The thank-you page is <code>/start/salamat</code> (use it for the &quot;Lead&quot; conversion in ads).
        </p>
      </section>

      <form action={saveLandingSettings} className="card space-y-3 text-sm">
        <h2>Page content</h2>
        <p className="muted text-xs">The headline, offer, benefits and FAQ here are for the general page (/start), written in Taglish. The Vector Scan and Consultation pages have their own Taglish and English text, but still take the doctor, promo prices and fees from here.</p>
        <label className="flex items-center gap-2"><input type="checkbox" name="landingEnabled" defaultChecked={v.landingEnabled === "1"} /> Landing page is on</label>
        <label className="block"><span className="label">Headline</span><input className="input" name="landingHeadline" maxLength={200} required defaultValue={v.landingHeadline} /></label>
        <label className="block"><span className="label">Sub-headline</span><textarea className="input" name="landingSubheadline" rows={2} maxLength={500} defaultValue={v.landingSubheadline} /></label>
        <label className="block"><span className="label">Offer / promo (optional, highlighted)</span><input className="input" name="landingOffer" maxLength={200} defaultValue={v.landingOffer} placeholder="E.g. ₱500 off sa first consultation ngayong Nobyembre" /></label>
        <fieldset className="space-y-3 rounded-xl border border-slate-200 p-3">
          <legend className="px-1 font-medium">Featured promo (leave the name blank to hide it)</legend>
          <label className="block"><span className="label">Service name</span><input className="input" name="landingPromoName" maxLength={80} defaultValue={v.landingPromoName} /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="label">Old price (₱)</span><input className="input" name="landingPromoOldPrice" type="number" min={0} defaultValue={v.landingPromoOldPrice} /></label>
            <label className="block"><span className="label">Promo price (₱)</span><input className="input" name="landingPromoPrice" type="number" min={0} defaultValue={v.landingPromoPrice} /></label>
          </div>
          <label className="block"><span className="label">Description</span><textarea className="input" name="landingPromoDesc" rows={3} maxLength={600} defaultValue={v.landingPromoDesc} /></label>
        </fieldset>
        <label className="block"><span className="label">Why us (one per line)</span><textarea className="input" name="landingBenefits" rows={5} maxLength={1500} defaultValue={v.landingBenefits} /></label>
        <label className="block"><span className="label">FAQ (one per line: Question | Answer)</span><textarea className="input font-mono text-xs" name="landingFaq" rows={6} maxLength={4000} defaultValue={v.landingFaq} /></label>
        <label className="block"><span className="label">Clinic contact number (tap-to-call on the page; blank = hide)</span><input className="input" name="clinicPhone" maxLength={30} inputMode="tel" defaultValue={v.clinicPhone} /></label>
        <label className="block"><span className="label">Clinic hours (display text only; online booking slots come from Schedule settings)</span><input className="input" name="clinicHours" maxLength={200} defaultValue={v.clinicHours} /></label>
        <label className="block"><span className="label">Doctor&apos;s name</span><input className="input" name="landingDoctorName" maxLength={80} required defaultValue={v.landingDoctorName} /></label>
        <label className="block"><span className="label">Doctor&apos;s title / specialty</span><input className="input" name="landingDoctorTitle" maxLength={150} defaultValue={v.landingDoctorTitle} /></label>
        <label className="block"><span className="label">About the doctor</span><textarea className="input" name="landingDoctorBio" rows={4} maxLength={1200} defaultValue={v.landingDoctorBio} /></label>
        <fieldset className="space-y-3 rounded-xl border border-slate-200 p-3">
          <legend className="px-1 font-medium">English versions (for the /en pages)</legend>
          <label className="block"><span className="label">About the doctor</span><textarea className="input" name="landingDoctorBioEn" rows={3} maxLength={1200} defaultValue={v.landingDoctorBioEn} /></label>
          <label className="block"><span className="label">Promo description</span><textarea className="input" name="landingPromoDescEn" rows={3} maxLength={600} defaultValue={v.landingPromoDescEn} /></label>
          <label className="block"><span className="label">Clinic hours</span><input className="input" name="clinicHoursEn" maxLength={200} defaultValue={v.clinicHoursEn} /></label>
          <label className="block"><span className="label">Fee note (Senior/PWD)</span><input className="input" name="landingFeeNoteEn" maxLength={250} defaultValue={v.landingFeeNoteEn} /></label>
        </fieldset>
        <label className="block"><span className="label">Button text</span><input className="input" name="landingCta" maxLength={60} required defaultValue={v.landingCta} /></label>
        <label className="block"><span className="label">Note under the fees (e.g. Senior/PWD rate)</span><input className="input" name="landingFeeNote" maxLength={250} defaultValue={v.landingFeeNote} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" name="landingShowFees" defaultChecked={v.landingShowFees === "1"} /> Show consultation types and fees (from Schedule settings)</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="landingShowTestimonials" defaultChecked={v.landingShowTestimonials === "1"} /> Show testimonials (4–5 stars only, with patient permission, not hidden)</label>
        <p className="muted text-xs">
          Reminder: avoid promises like &quot;gagaling&quot; or &quot;cure&quot; in the headline and offer. Facebook ads and the FDA/DOH rules on health advertising do not allow them.
        </p>
        <button className="btn">Save</button>
      </form>
    </>
  );
}
