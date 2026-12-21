import Link from "next/link";
import { db } from "@/lib/db";
import { decryptOptional } from "@/lib/crypto";
import { formatDate } from "@/lib/time";
import { ChartFiles } from "./chart/ChartFiles";
import { deleteWholeChart } from "../chart-actions";

const dateLabel = (d: string) => formatDate(new Date(`${d}T12:00:00+08:00`));

/**
 * Patient chart (Owner, Dec 21 2026): every consultation's SOAP, lab results and treatment (with the reseta), newest first, so Doc sees the
 * patient's history at a glance when they come back. Online konsulta answers with an e-reseta are listed too.
 */
export async function ChartTab({ patientId, canWrite }: { patientId: string; canWrite: boolean }) {
  const [entries, consults] = await Promise.all([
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
  ]);

  return (
    <div className="space-y-3">
      {canWrite && <Link href={`/patients/${patientId}/chart/new`} className="btn">+ Mag-upload sa chart</Link>}
      {entries.length === 0 && (
        <p className="card muted text-sm">Wala pang laman ang chart. I-upload ang picture o PDF ng SOAP, lab results at treatment (kasama ang reseta) pagkatapos ng konsulta.</p>
      )}
      <ol className="space-y-3">
        {entries.map((e) => {
          const note = decryptOptional(e.noteEnc);
          return (
            <li key={e.id} className="card">
              <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">{dateLabel(e.date)}</div>
                  <div className="muted text-xs">
                    {[e.appointment?.consultationType.name, note].filter(Boolean).join(" · ") || "Konsulta"}
                  </div>
                </div>
                {canWrite && <Link href={`/patients/${patientId}/chart/${e.id}`} className="text-sm text-brand-700 hover:underline">Edit / dagdag</Link>}
              </div>
              <ChartFiles files={e.attachments} />
            </li>
          );
        })}
      </ol>
      {consults.length > 0 && (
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
