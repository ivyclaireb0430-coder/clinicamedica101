import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import { formatDateTime, manilaDateString, todayManila } from "@/lib/time";
import { BackLink, PageHeader } from "@/components/ui";
import { ChartEntryForm } from "../ChartEntryForm";
import { saveChartEntry } from "../../../chart-actions";

export default async function NewChartEntry({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ appointmentId?: string; error?: string }> }) {
  const user = await requirePermission("chart:add");
  const { id } = await params;
  const sp = await searchParams;
  const patient = await db.patient.findUnique({
    where: { id },
    include: { lead: { include: { appointments: { orderBy: { startAt: "desc" }, take: 20 } } } },
  });
  if (!patient) notFound();
  const appointments = patient.lead?.appointments ?? [];
  const appt = appointments.find((a) => a.id === sp.appointmentId);
  return (
    <>
      <BackLink href={can(user.role, "clinical:read") ? `/patients/${id}?tab=chart` : `/patients/${id}`} label={`${patient.firstName} ${patient.lastName ?? ""}`} />
      <PageHeader title="Mag-upload sa chart" subtitle={patient.patientNo} />
      {sp.error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{sp.error}</p>}
      <ChartEntryForm
        action={saveChartEntry.bind(null, id, null)}
        date={appt ? manilaDateString(appt.startAt) : todayManila()}
        appointmentId={appt?.id}
        appointments={appointments.map((a) => ({ id: a.id, label: formatDateTime(a.startAt) }))}
        isNew
      />
    </>
  );
}
