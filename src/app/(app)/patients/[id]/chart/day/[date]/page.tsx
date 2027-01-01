import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import { decrypt, decryptOptional } from "@/lib/crypto";
import { CHART_ICONS, CHART_KINDS, type ChartKind } from "@/lib/chart";
import { audit } from "@/lib/audit";
import { formatDate } from "@/lib/time";
import { BackLink, PageHeader } from "@/components/ui";
import { chartConsults } from "@/lib/consult/chart";
import { ConsultChartCard } from "../../ConsultChartCard";
import { PdfPages } from "../../PdfPages";

const dateLabel = (d: string) => formatDate(new Date(`${d}T12:00:00+08:00`));

/**
 * One visit date of the patient chart, everything on one page (Owner, Dec 28 2026: "kapag binuksan per date ay makikita
 * na lahat ng inupload for that date ... no need na mag-exit isa isa for easy access kay doc"). Pictures and PDFs are shown
 * full size, section by section, so Doc just scrolls; the previous and next visit dates are one tap away.
 */
export default async function ChartDayPage({ params }: { params: Promise<{ id: string; date: string }> }) {
  const user = await requirePermission("clinical:read");
  const { id, date } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) notFound();
  const patient = await db.patient.findUnique({ where: { id }, select: { id: true, firstName: true, lastName: true, patientNo: true } });
  if (!patient) notFound();
  const [entries, dates, allConsults] = await Promise.all([
    db.chartEntry.findMany({
      where: { patientId: id, date },
      orderBy: { createdAt: "asc" },
      include: { attachments: { orderBy: { createdAt: "asc" } }, appointment: { include: { consultationType: true } } },
    }),
    db.chartEntry.findMany({ where: { patientId: id }, distinct: ["date"], orderBy: { date: "desc" }, select: { date: true } }),
    chartConsults(id),
  ]);
  const consults = allConsults.filter((c) => c.date === date);
  if (!entries.length && !consults.length) notFound();
  await audit({ userId: user.id, action: "VIEW", entity: "ChartDay", entityId: `${id}:${date}` });

  const canWrite = can(user.role, "clinical:write");
  const files = entries.flatMap((e) => e.attachments.map((a) => ({ ...a, name: decrypt(a.filenameEnc) })));
  const sections = (Object.keys(CHART_KINDS) as ChartKind[]).map((k) => [k, files.filter((f) => f.kind === k)] as const).filter(([k, fs]) => fs.length || (k === "ONLINE" && consults.length));
  const labels = [...new Set(entries.map((e) => [e.appointment?.consultationType.name, decryptOptional(e.noteEnc)].filter(Boolean).join(" · ")).filter(Boolean))];
  // Visit dates: chart uploads and answered online konsulta.
  const allDates = [...new Set([...dates.map((d) => d.date), ...allConsults.map((c) => c.date)])].sort((a, b) => b.localeCompare(a));
  const i = allDates.indexOf(date);
  const newer = i > 0 ? allDates[i - 1] : null;
  const older = i >= 0 && i < allDates.length - 1 ? allDates[i + 1] : null;
  const canConsult = can(user.role, "consult:review");
  const name = `${patient.firstName} ${patient.lastName ?? ""}`.trim();
  const dayHref = (d: string) => `/patients/${id}/chart/day/${d}`;

  return (
    <>
      <BackLink href={`/patients/${id}?tab=chart&day=${date}#day-${date}`} label={`Bumalik sa chart ni ${name}`} />
      <PageHeader title={dateLabel(date)} subtitle={`${name} · ${patient.patientNo}${labels.length ? ` · ${labels.join(" · ")}` : ""}`} />

      <nav className="sticky top-0 z-10 -mx-4 mb-4 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white/95 px-4 py-2 text-sm backdrop-blur">
        <Link href={`/patients/${id}?tab=chart&day=${date}#day-${date}`} className="btn">☰ Chart</Link>
        {older ? <Link href={dayHref(older)} className="btn-secondary">← {dateLabel(older)}</Link> : <span className="btn-secondary opacity-40">← Wala nang mas luma</span>}
        {newer ? <Link href={dayHref(newer)} className="btn-secondary">{dateLabel(newer)} →</Link> : <span className="btn-secondary opacity-40">Pinakabago</span>}
        <span className="mx-1 hidden h-5 w-px bg-slate-200 sm:inline-block" />
        {sections.map(([k, fs]) => (
          <a key={k} href={`#${k}`} className="badge">{CHART_ICONS[k]} {CHART_KINDS[k]} ({fs.length + (k === "ONLINE" ? consults.length : 0)})</a>
        ))}
      </nav>

      <div className="space-y-6">
        {sections.map(([k, fs]) => (
          <section key={k} id={k} className="scroll-mt-16 space-y-3">
            <h2 className="text-base font-semibold">{CHART_ICONS[k]} {CHART_KINDS[k]}</h2>
            {fs.map((f) => (
              <figure key={f.id} className="card p-2">
                {f.mimeType.startsWith("image/") ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/files/${f.id}`} alt={f.name} loading="lazy" className="mx-auto max-h-[90vh] w-auto max-w-full rounded" />
                ) : (
                  <PdfPages src={`/api/files/${f.id}`} title={f.name} />
                )}
                <figcaption className="mt-1 flex flex-wrap justify-between gap-2 px-1 text-xs text-slate-500">
                  <span className="truncate">{f.name}</span>
                  <a href={`/api/files/${f.id}`} download={f.name} className="text-brand-700 hover:underline">I-download</a>
                </figcaption>
              </figure>
            ))}
            {k === "ONLINE" && consults.map((c) => <ConsultChartCard key={c.id} c={c} full showFiles={canConsult} />)}
          </section>
        ))}
      </div>

      {canWrite && entries.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {entries.map((e, n) => (
            <Link key={e.id} href={`/patients/${id}/chart/${e.id}`} className="text-brand-700 hover:underline">
              Edit / dagdag{entries.length > 1 ? ` (upload ${n + 1})` : ""}
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
