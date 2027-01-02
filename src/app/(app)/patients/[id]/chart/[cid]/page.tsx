import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { decrypt, decryptOptional } from "@/lib/crypto";
import { chartAiOn } from "@/lib/chart-ai";
import { CHART_KINDS, type ChartKind } from "@/lib/chart";
import { audit } from "@/lib/audit";
import { formatDateTime } from "@/lib/time";
import { BackLink, PageHeader } from "@/components/ui";
import { ChartEntryForm } from "../ChartEntryForm";
import { ChartFiles } from "../ChartFiles";
import { deleteChartEntry, deleteChartFile, rereadChartFile, saveChartEntry } from "../../../chart-actions";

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
  const aiOn = await chartAiOn();

  return (
    <>
      <BackLink href={`/patients/${id}?tab=chart&day=${entry.date}#day-${entry.date}`} label={`Back to ${patient.firstName} ${patient.lastName ?? ""}'s chart`.trim()} />
      <PageHeader title="Chart entry" subtitle={`${patient.patientNo} · last updated ${formatDateTime(entry.updatedAt)}`} />
      {sp.saved && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Saved.</p>}
      {sp.error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{sp.error}</p>}

      <section className="card mb-4">
        <h2 className="mb-2">Files</h2>
        <ChartFiles
          files={entry.attachments}
          aiOn={aiOn}
          onDelete={(fileId) => (
            <form action={deleteChartFile.bind(null, id, cid, fileId)}>
              <button className="text-xs text-red-600 hover:underline">Remove</button>
            </form>
          )}
        />
      </section>

      {aiOn && entry.attachments.length > 0 && (
        <section className="card mb-4 space-y-2 text-sm">
          <h2>🔎 Read by the AI</h2>
          <p className="muted text-xs">For search only. The file itself is still the record; the AI may misread things.</p>
          {entry.attachments.map((f) => {
            const text = decryptOptional(f.textEnc);
            return (
              <details key={f.id} className="rounded-lg border border-slate-200 p-2">
                <summary className="cursor-pointer">
                  {CHART_KINDS[f.kind as ChartKind] ?? f.kind} · {decrypt(f.filenameEnc)}{" "}
                  <span className="muted text-xs">{f.textStatus === "DONE" ? "" : f.textStatus === "FAILED" ? "(could not read)" : "(still reading)"}</span>
                </summary>
                {text && <pre className="mt-2 whitespace-pre-wrap font-sans text-xs">{text}</pre>}
                {f.textStatus !== "DONE" && (
                  <form action={rereadChartFile.bind(null, id, cid, f.id)} className="mt-2">
                    <button className="text-xs text-brand-700 underline">Read again</button>
                  </form>
                )}
              </details>
            );
          })}
        </section>
      )}

      <p className="mb-2 text-sm font-medium text-slate-600">Change details or add files</p>
      <ChartEntryForm
        action={saveChartEntry.bind(null, id, cid)}
        date={entry.date}
        note={decryptOptional(entry.noteEnc)}
        appointmentId={entry.appointmentId}
        appointments={(patient.lead?.appointments ?? []).map((a) => ({ id: a.id, label: formatDateTime(a.startAt) }))}
        isNew={false}
      />

      <details className="card mt-4 text-sm">
        <summary className="cursor-pointer font-medium text-red-700">Delete the whole entry</summary>
        <form action={deleteChartEntry.bind(null, id, cid)} className="mt-3 space-y-2">
          <p className="muted">Only for wrong uploads (e.g. the wrong patient). All its files are deleted too.</p>
          <input className="input" name="confirm" placeholder='Type "DELETE"' autoComplete="off" />
          <button className="btn-secondary text-red-700">Delete</button>
        </form>
      </details>
    </>
  );
}
