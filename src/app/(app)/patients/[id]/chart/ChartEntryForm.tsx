import { CameraCapture } from "./CameraCapture";
import { CHART_ACCEPT, CHART_ICONS, CHART_KINDS, chartField, cameraField, PDF_ONLY_KINDS, type ChartKind } from "@/lib/chart";

const HINTS: Record<ChartKind, string> = {
  INFO_SHEET: "Picture of the info sheet the patient filled in. It becomes a PDF right away.",
  SOAP: "Subjective, Objective, Assessment, Plan: picture or scan of Doc's notes.",
  LAB: "Lab, imaging and other results.",
  TREATMENT: "Treatment or therapy given.",
  PRESCRIPTION: "Prescription given by Doc.",
  ONLINE: "Screenshot or PDF of an online consult outside the app (e.g. Messenger or Viber). Consults done in the app are already in the chart.",
};

export function ChartEntryForm({
  action, date, note, appointments, appointmentId, isNew,
}: {
  action: (fd: FormData) => Promise<void>;
  date: string;
  note?: string | null;
  appointments: { id: string; label: string }[];
  appointmentId?: string | null;
  isNew: boolean;
}) {
  return (
    <form action={action} className="card grid gap-4 md:grid-cols-2">
      <div>
        <label className="label" htmlFor="date">Consult date</label>
        <input className="input" id="date" name="date" type="date" defaultValue={date} required />
      </div>
      <div>
        <label className="label" htmlFor="appointmentId">Appointment (optional)</label>
        <select className="input" id="appointmentId" name="appointmentId" defaultValue={appointmentId ?? ""}>
          <option value="">None</option>
          {appointments.map((a) => (
            <option key={a.id} value={a.id}>{a.label}</option>
          ))}
        </select>
      </div>
      <div className="md:col-span-2">
        <label className="label" htmlFor="note">Short label (optional)</label>
        <input className="input" id="note" name="note" maxLength={300} defaultValue={note ?? ""} placeholder="E.g. Follow-up, BP check" />
      </div>
      <div className="grid gap-3 md:col-span-2 md:grid-cols-2 xl:grid-cols-3">
        {(Object.keys(CHART_KINDS) as ChartKind[]).map((k, i) => (
          <div key={k} className="rounded-lg border border-dashed border-slate-300 p-3">
            <label className="label" htmlFor={chartField(k)}>{i + 1}. {CHART_ICONS[k]} {CHART_KINDS[k]}</label>
            <CameraCapture name={cameraField(k)} />
            <p className="muted mt-2 text-xs">{PDF_ONLY_KINDS.includes(k) ? "or choose a PDF:" : "or choose a file (kept separate, not added to the PDF):"}</p>
            <input className="input" id={chartField(k)} name={chartField(k)} type="file" multiple accept={PDF_ONLY_KINDS.includes(k) ? "application/pdf,image/jpeg,image/png" : CHART_ACCEPT} />
            <p className="muted mt-1 text-xs">{HINTS[k]}</p>
          </div>
        ))}
      </div>
      <div className="md:col-span-2">
        <button className="btn w-full sm:w-auto">{isNew ? "Save to chart" : "Save"}</button>
        <p className="muted mt-2 text-xs">Pictures from the camera or gallery become one PDF per section. JPG, PNG or PDF only, up to 10 MB per file. Encrypted, and only Doc and the Owner can see them.</p>
      </div>
    </form>
  );
}
