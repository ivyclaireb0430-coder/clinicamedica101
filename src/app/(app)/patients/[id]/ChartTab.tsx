import Link from "next/link";
import { db } from "@/lib/db";
import { decrypt, decryptOptional } from "@/lib/crypto";
import { formatDate } from "@/lib/time";
import { CHART_ICONS, CHART_KINDS, groupChartByDate, searchChart, snippet, type ChartKind } from "@/lib/chart";
import { chartAiOn } from "@/lib/chart-ai";
import { ChartFiles } from "./chart/ChartFiles";
import { deleteWholeChart, setChartAiRead } from "../chart-actions";

const dateLabel = (d: string) => formatDate(new Date(`${d}T12:00:00+08:00`));

/**
 * Patient chart (Owner, Dec 21 2026): every consultation's SOAP, lab results and treatment (with the reseta), newest
 * first, so Doc sees the patient's history at a glance when they come back. A search box and section tabs find a file
 * by date, label, file name, or (when the AI reads the files) what is written in it. Online konsulta answers with an
 * e-reseta are listed too. The chart is a list of visit dates (Dec 28 2026): opening a date shows everything uploaded
 * for that day, in every section, even if it was uploaded at different times.
 */
export async function ChartTab({ patientId, canWrite, canManage, q = "", sec, day }: { patientId: string; canWrite: boolean; canManage: boolean; q?: string; sec?: string; day?: string }) {
  const section = sec && sec in CHART_KINDS ? (sec as ChartKind) : null;
  const [entries, consults, aiOn, aiSetting] = await Promise.all([
    db.chartEntry.findMany({
      where: { patientId },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      include: { attachments: { orderBy: { createdAt: "asc" } }, appointment: { include: { consultationType: true } } },
    }),
    db.consultSession.findMany({
      where: { patientId, status: { in: ["SENT", "CLOSED"] }, sentAt: { not: null } },
      orderBy: { sentAt: "desc" },
      select: { id: true, sentAt: true, prescriptionEnc: true },
    }),
    chartAiOn(),
    db.setting.findUnique({ where: { key: "chartAiRead" } }),
  ]);
  const query = q.trim().slice(0, 100);
  const searchable = entries.map((e) => ({
    id: e.id,
    date: e.date,
    dateLabel: dateLabel(e.date),
    label: [e.appointment?.consultationType.name, decryptOptional(e.noteEnc)].filter(Boolean).join(" · ") || null,
    files: e.attachments.map((a) => ({ ...a, name: decrypt(a.filenameEnc), text: decryptOptional(a.textEnc) })),
  }));
  const shown = searchChart(searchable, query, section);
  const days = groupChartByDate(shown);
  const filtered = Boolean(query || section);
  const snippets: Record<string, string> = {};
  if (query) for (const e of shown) for (const f of e.files) { const s = f.text && snippet(f.text, query); if (s) snippets[f.id] = s; }
  const counts = Object.fromEntries((Object.keys(CHART_KINDS) as ChartKind[]).map((k) => [k, entries.reduce((n, e) => n + e.attachments.filter((a) => a.kind === k).length, 0)]));
  const href = (s: ChartKind | null) => `/patients/${patientId}?tab=chart${s ? `&sec=${s}` : ""}${query ? `&q=${encodeURIComponent(query)}` : ""}`;

  return (
    <div className="space-y-3">
      {canWrite && <Link href={`/patients/${patientId}/chart/new`} className="btn">+ Mag-upload sa chart</Link>}
      {entries.length === 0 && (
        <p className="card muted text-sm">Wala pang laman ang chart. I-upload ang picture o PDF ng info sheet, SOAP, lab results, treatment at prescription pagkatapos ng konsulta.</p>
      )}

      {entries.length > 0 && (
        <section className="card space-y-2">
          <div className="flex gap-1 overflow-x-auto">
            <Link href={href(null)} className={`badge shrink-0 ${!section ? "bg-brand-600 text-white" : ""}`}>Lahat</Link>
            {(Object.keys(CHART_KINDS) as ChartKind[]).map((k) => (
              <Link key={k} href={href(k)} className={`badge shrink-0 ${section === k ? "bg-brand-600 text-white" : ""}`}>
                {CHART_ICONS[k]} {CHART_KINDS[k]} ({counts[k]})
              </Link>
            ))}
          </div>
          <form method="get" className="flex gap-2">
            <input type="hidden" name="tab" value="chart" />
            {section && <input type="hidden" name="sec" value={section} />}
            <input
              className="input flex-1"
              type="search"
              name="q"
              defaultValue={query}
              placeholder={aiOn ? `Hanapin sa ${section ? CHART_KINDS[section] : "chart"}: salita sa file, petsa, label…` : `Hanapin sa ${section ? CHART_KINDS[section] : "chart"}: petsa, label, pangalan ng file…`}
            />
            <button className="btn-secondary">Hanapin</button>
          </form>
          {query && (
            <p className="muted text-xs">
              {shown.reduce((n, e) => n + e.files.length, 0)} file ang tugma sa “{query}”. <Link href={`/patients/${patientId}?tab=chart${section ? `&sec=${section}` : ""}`} className="text-brand-700 underline">Alisin ang search</Link>
            </p>
          )}
        </section>
      )}

      <ol className="space-y-2">
        {days.map((d, i) => {
          const files = d.entries.flatMap((e) => e.files);
          const kinds = (Object.keys(CHART_KINDS) as ChartKind[]).filter((k) => files.some((f) => f.kind === k));
          const labels = [...new Set(d.entries.map((e) => e.label).filter(Boolean))];
          return (
            <li key={d.date} id={`day-${d.date}`} className="scroll-mt-4">
              <details className="card group" open={filtered || (day ? day === d.date : i === 0)}>
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">
                      <span className="mr-1 inline-block text-slate-400 transition-transform group-open:rotate-90">▸</span>
                      {d.dateLabel}
                    </div>
                    <div className="muted text-xs">{labels.join(" · ") || "Konsulta"}</div>
                  </div>
                  <div className="text-right text-xs text-slate-500">
                    <div>{kinds.map((k) => CHART_ICONS[k]).join(" ")}</div>
                    <div>{files.length} file</div>
                  </div>
                </summary>
                <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                  <Link href={`/patients/${patientId}/chart/day/${d.date}`} className="btn w-full justify-center sm:w-auto">📖 Tingnan lahat ng file sa araw na ito</Link>
                  <ChartFiles files={files} snippets={snippets} aiOn={aiOn} />
                  {canWrite && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                      {d.entries.map((e, n) => (
                        <Link key={e.id} href={`/patients/${patientId}/chart/${e.id}`} className="text-brand-700 hover:underline">
                          Edit / dagdag{d.entries.length > 1 ? ` (upload ${d.entries.length - n}${e.label ? `: ${e.label}` : ""})` : ""}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </details>
            </li>
          );
        })}
      </ol>
      {entries.length > 0 && shown.length === 0 && <p className="card muted text-sm">Walang tugma. Subukan ang ibang salita o ang “Lahat”.</p>}

      {consults.length > 0 && !query && !section && (
        <section className="card text-sm">
          <h2 className="mb-2">Online konsulta</h2>
          <ul className="space-y-1">
            {consults.map((c) => (
              <li key={c.id} className="flex flex-wrap justify-between gap-2">
                <Link href={`/consults/${c.id}`} className="text-brand-700 hover:underline">{formatDate(c.sentAt!)} · sagot ni Doc</Link>
                {c.prescriptionEnc && <Link href={`/consults/${c.id}/reseta`} className="text-brand-700 hover:underline">℞ e-reseta</Link>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {canManage && (
        <details className="card text-sm">
          <summary className="cursor-pointer font-medium">🔎 AI search sa loob ng mga file: {aiSetting?.value === "1" ? "ON" : "OFF"}</summary>
          <form action={setChartAiRead.bind(null, patientId)} className="mt-3 space-y-2">
            <p className="muted">
              Kapag ON, babasahin ng AI ang bawat chart file (pati sulat-kamay) para mahanap ang mga salitang nakasulat dito, hal. “FBS” o pangalan ng gamot.
              Ipapadala ang mga file sa Anthropic (ang AI na gamit din ng Messenger at Online konsulta) para mabasa. Naka-encrypt ang nabasang text at para sa search lang.
            </p>
            {aiSetting?.value === "1" ? (
              <button name="on" value="0" className="btn-secondary">I-OFF</button>
            ) : (
              <>
                <label className="flex items-start gap-2">
                  <input type="checkbox" name="consent" className="mt-1" />
                  <span>Nakasaad sa privacy notice at pumayag ang mga pasyente na puwedeng iproseso ng AI service provider ang kanilang records.</span>
                </label>
                <button name="on" value="1" className="btn">I-ON</button>
              </>
            )}
          </form>
        </details>
      )}

      {canWrite && entries.length > 0 && (
        <details className="card text-sm">
          <summary className="cursor-pointer font-medium text-red-700">Burahin ang buong chart</summary>
          <form action={deleteWholeChart.bind(null, patientId)} className="mt-3 space-y-2">
            <p className="muted">
              Mabubura ang lahat ng {entries.length} entry at ang mga file nito (hal. pasyenteng hindi na bumalik). Hindi na ito maibabalik.
              Mananatili ang patient record, billing, at ibang tab.
            </p>
            <input className="input" name="confirm" placeholder='I-type ang "BURAHIN"' autoComplete="off" />
            <button className="btn-secondary text-red-700">Burahin ang chart</button>
          </form>
        </details>
      )}
    </div>
  );
}
