import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { decryptOptional } from "@/lib/crypto";
import { audit } from "@/lib/audit";
import { formatDateTime } from "@/lib/time";
import { BackLink, PageHeader } from "@/components/ui";
import { ChartEntryForm } from "../ChartEntryForm";
import { ChartFiles } from "../ChartFiles";
import { deleteChartEntry, deleteChartFile, saveChartEntry } from "../../../chart-actions";

export default async function ChartEntryPage({ params, searchParams }: { params: Promise<{ id: string; cid: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const user = await requirePermission("clinical:write");
  const { id, cid } = await params;
  const sp = await searchParams;
  const entry = await db.chartEntry.findFirst({
    where: { id: cid, patientId: id },
    include: {
      attachments: { orderBy: { createdAt: "asc" } },
      patient: { include: { lead: { include: { appointments: { orderBy: { startAt: "desc" }, take: 20 } } } } },
    },
  });
  if (!entry) notFound();
  await audit({ userId: user.id, action: "VIEW", entity: "ChartEntry", entityId: cid });
  const { patient } = entry;

  return (
    <>
      <BackLink href={`/patients/${id}?tab=chart`} label={`${patient.firstName} ${patient.lastName ?? ""}`} />
      <PageHeader title="Chart entry" subtitle={`${patient.patientNo} · last updated ${formatDateTime(entry.updatedAt)}`} />
      {sp.saved && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Saved.</p>}
      {sp.error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{sp.error}</p>}

      <section className="card mb-4">
        <h2 className="mb-2">Mga file</h2>
        <ChartFiles
          files={entry.attachments}
          onDelete={(fileId) => (
            <form action={deleteChartFile.bind(null, id, cid, fileId)}>
              <button className="text-xs text-red-600 hover:underline">Alisin</button>
            </form>
          )}
        />
      </section>

      <p className="mb-2 text-sm font-medium text-slate-600">Baguhin ang detalye o magdagdag ng file</p>
      <ChartEntryForm
        action={saveChartEntry.bind(null, id, cid)}
        date={entry.date}
        note={decryptOptional(entry.noteEnc)}
        appointmentId={entry.appointmentId}
        appointments={(patient.lead?.appointments ?? []).map((a) => ({ id: a.id, label: formatDateTime(a.startAt) }))}
        isNew={false}
      />

      <details className="card mt-4 text-sm">
        <summary className="cursor-pointer font-medium text-red-700">Burahin ang buong entry</summary>
        <form action={deleteChartEntry.bind(null, id, cid)} className="mt-3 space-y-2">
          <p className="muted">Para lang sa maling upload (hal. ibang pasyente). Mabubura rin ang lahat ng file nito.</p>
          <input className="input" name="confirm" placeholder='I-type ang "BURAHIN"' autoComplete="off" />
          <button className="btn-secondary text-red-700">Burahin</button>
        </form>
      </details>
    </>
  );
}
