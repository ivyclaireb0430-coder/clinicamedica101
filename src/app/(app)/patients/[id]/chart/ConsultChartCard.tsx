import Link from "next/link";
import type { ChartConsult } from "@/lib/consult/chart";
import { formatDateTime } from "@/lib/time";
import { ChartFileViewer } from "./ChartFileViewer";
import { PdfPages } from "./PdfPages";

const CHANNEL: Record<string, string> = { WEBSITE: "website", MESSENGER: "Messenger" };

/**
 * One answered online konsulta in the patient chart (Jan 1 2027): Doc's answer, the e-reseta and the files, on the date
 * Doc answered. `full` (the day view) shows the whole answer and the files opened; the Chart tab shows a short version
 * with thumbnails that open inside the app.
 */
export function ConsultChartCard({ c, full = false, showFiles }: { c: ChartConsult; full?: boolean; showFiles: boolean }) {
  const note = c.note ?? "";
  const short = !full && note.length > 280 ? `${note.slice(0, 280).trimEnd()}…` : note;
  return (
    <div className="space-y-2 rounded-lg border border-sky-100 bg-sky-50/50 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-slate-500">
          Sagot ni Doc · {CHANNEL[c.channel] ?? c.channel}
          {c.videoAt && <> · 📹 video call {formatDateTime(c.videoAt)}</>}
          {c.needsVisit && <> · 🏥 pinapunta sa clinic</>}
        </span>
        <span className="flex gap-3">
          <Link href={`/consults/${c.id}`} className="text-brand-700 hover:underline">Buksan ang konsulta</Link>
          {c.rx.length > 0 && <Link href={`/consults/${c.id}/reseta`} className="text-brand-700 hover:underline">℞ e-reseta</Link>}
        </span>
      </div>
      {short && <p className="whitespace-pre-line text-slate-800">{short}</p>}
      {c.rx.length > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">℞ E-reseta</p>
          <ol className="list-decimal pl-5">
            {c.rx.map((l, i) => (
              <li key={i}>
                <b>{l.drug}</b>{l.brand ? ` (${l.brand})` : ""} {l.form} {l.qty && `#${l.qty}`}
                <div className="muted text-xs">Sig: {l.sig}</div>
              </li>
            ))}
          </ol>
        </div>
      )}
      {showFiles && c.files.length > 0 &&
        (full ? (
          <div className="space-y-3">
            {c.files.map((f) => (
              <figure key={f.id} className="rounded bg-white p-2">
                {f.mimeType.startsWith("image/") ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/consult-files/${f.id}`} alt={f.name} loading="lazy" className="mx-auto max-h-[90vh] w-auto max-w-full rounded" />
                ) : f.mimeType === "application/pdf" ? (
                  <PdfPages src={`/api/consult-files/${f.id}`} title={f.name} />
                ) : null}
                <figcaption className="mt-1 flex justify-between gap-2 text-xs text-slate-500">
                  <span className="truncate">{f.byDoctor ? "Mula kay Doc: " : "Mula sa pasyente: "}{f.name}</span>
                  <a href={`/api/consult-files/${f.id}`} download={f.name} className="text-brand-700 hover:underline">I-download</a>
                </figcaption>
              </figure>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {c.files.map((f) => (
              <div key={f.id} className="w-28 sm:w-32">
                <ChartFileViewer id={f.id} name={f.name} mimeType={f.mimeType} src={`/api/consult-files/${f.id}`}>
                  {f.mimeType.startsWith("image/") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/consult-files/${f.id}`} alt={f.name} loading="lazy" className="h-32 w-full object-cover sm:h-36" />
                  ) : (
                    <div className="flex h-32 flex-col items-center justify-center gap-1 text-slate-600 sm:h-36">
                      <span className="text-3xl">📄</span>
                      <span className="text-xs font-semibold">PDF</span>
                    </div>
                  )}
                </ChartFileViewer>
                <p className="mt-0.5 truncate text-[11px] text-slate-500">{f.byDoctor ? "Doc: " : "Pasyente: "}{f.name}</p>
              </div>
            ))}
          </div>
        ))}
    </div>
  );
}
