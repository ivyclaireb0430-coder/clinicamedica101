import Link from "next/link";
import { requirePermission } from "@/lib/session";
import { getSetting } from "@/lib/settings";
import { parseServices, parseTreatments } from "@/lib/site-content";
import { BackLink, PageHeader } from "@/components/ui";
import { saveWebsiteSettings } from "../actions";

const KEYS = ["siteEnabled", "siteHeadline", "siteHeadlineEn", "siteIntro", "siteIntroEn", "siteServices", "siteServicesEn", "siteTreatments", "siteTreatmentsEn"] as const;

export default async function WebsiteSettings({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  await requirePermission("settings:manage");
  const sp = await searchParams;
  const v = Object.fromEntries(await Promise.all(KEYS.map(async (k) => [k, await getSetting(k)] as const))) as Record<(typeof KEYS)[number], string>;
  const appUrl = process.env.APP_URL ?? "";
  const count = {
    tl: parseServices(v.siteServices).length, en: parseServices(v.siteServicesEn).length,
    treatTl: parseTreatments(v.siteTreatments).length, treatEn: parseTreatments(v.siteTreatmentsEn).length,
  };

  return (
    <>
      <BackLink href="/settings" label="More" />
      <PageHeader
        title="Website"
        subtitle="The clinic's public website: services, doctor, fees, location and hours. The Book buttons go to the landing pages' booking form."
        action={<Link href="/clinic" target="_blank" className="btn-secondary">View website ↗</Link>}
      />
      {sp.saved && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Saved.</p>}

      <section className="card mb-4 space-y-2 text-sm">
        <h2>Website address</h2>
        <div><span className="label">English (main)</span><code className="block break-all text-xs">{appUrl}/clinic</code></div>
        <div><span className="label">Taglish</span><code className="block break-all text-xs">{appUrl}/clinic/tl</code></div>
        <p className="muted text-xs">
          The doctor, bio, contact number, clinic hours, promo and FAQ come from <Link href="/settings/landing" className="text-brand-700 underline">Landing page settings</Link>.
          Consultation fees come from <Link href="/settings/schedule" className="text-brand-700 underline">Schedule, fees & closed dates</Link>.
        </p>
        <p className="muted text-xs">
          Bookings from the website get the tracking code <code>website</code>. To see them separately on the Dashboard, create a campaign with
          the tracking code <code>website</code> in <Link href="/settings/campaigns" className="text-brand-700 underline">Campaigns & tracking links</Link>.
        </p>
      </section>

      <form action={saveWebsiteSettings} className="card space-y-3 text-sm">
        <h2>Website content</h2>
        <label className="flex items-center gap-2"><input type="checkbox" name="siteEnabled" defaultChecked={v.siteEnabled === "1"} /> Website is on</label>
        <label className="block"><span className="label">Headline (Taglish, for /clinic/tl)</span><input className="input" name="siteHeadline" maxLength={200} required defaultValue={v.siteHeadline} /></label>
        <label className="block"><span className="label">Intro (Taglish)</span><textarea className="input" name="siteIntro" rows={3} maxLength={600} defaultValue={v.siteIntro} /></label>
        <label className="block">
          <span className="label">Services (Taglish), {count.tl} now. One per line: Name | Description | link</span>
          <textarea className="input font-mono text-xs" name="siteServices" rows={8} maxLength={5000} defaultValue={v.siteServices} />
        </label>
        <label className="block">
          <span className="label">Treatments (Taglish), {count.treatTl} now. One per line: Name | Description | (optional) &quot;Paano ito gumagana&quot; (how it works) points, separated by ;</span>
          <textarea className="input font-mono text-xs" name="siteTreatments" rows={10} maxLength={8000} defaultValue={v.siteTreatments} />
        </label>
        <fieldset className="space-y-3 rounded-xl border border-slate-200 p-3">
          <legend className="px-1 font-medium">English (for /clinic, the main website)</legend>
          <label className="block"><span className="label">Headline</span><input className="input" name="siteHeadlineEn" maxLength={200} required defaultValue={v.siteHeadlineEn} /></label>
          <label className="block"><span className="label">Intro</span><textarea className="input" name="siteIntroEn" rows={3} maxLength={600} defaultValue={v.siteIntroEn} /></label>
          <label className="block">
            <span className="label">Services, {count.en} now. One per line: Name | Description | link</span>
            <textarea className="input font-mono text-xs" name="siteServicesEn" rows={8} maxLength={5000} defaultValue={v.siteServicesEn} />
          </label>
          <label className="block">
            <span className="label">Treatments, {count.treatEn} now. One per line: Name | Description | (optional) &quot;How it works&quot; points, separated by ;</span>
            <textarea className="input font-mono text-xs" name="siteTreatmentsEn" rows={10} maxLength={8000} defaultValue={v.siteTreatmentsEn} />
          </label>
        </fieldset>
        <p className="muted text-xs">
          The <b>link</b> is the page the service&apos;s Book button opens: <code>consultation</code>, <code>vector-scan</code>, or <code>start</code> (general page).
          When blank, consultation. For example: <code>Vector Scan | Non-invasive na scan... | vector-scan</code>
        </p>
        <p className="muted text-xs">
          Reminder: avoid promises like &quot;gagaling&quot;, &quot;cure&quot; or &quot;guaranteed&quot;. The FDA/DOH rules on health advertising do not allow them.
        </p>
        <button className="btn">Save</button>
      </form>
    </>
  );
}
