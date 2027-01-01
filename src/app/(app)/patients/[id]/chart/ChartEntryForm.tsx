import { CameraCapture } from "./CameraCapture";
import { CHART_ACCEPT, CHART_ICONS, CHART_KINDS, chartField, cameraField, PDF_ONLY_KINDS, type ChartKind } from "@/lib/chart";

const HINTS: Record<ChartKind, string> = {
  INFO_SHEET: "Picture ng info sheet na sinagutan ng pasyente. Magiging PDF agad.",
  SOAP: "Subjective, Objective, Assessment, Plan: picture o scan ng notes ni Doc.",
  LAB: "Lab, imaging at iba pang resulta.",
  TREATMENT: "Treatment o therapy na binigay.",
  PRESCRIPTION: "Reseta na binigay ni Doc.",
  ONLINE: "Screenshot o PDF ng online konsulta sa labas ng app (hal. Messenger o Viber). Kusa nang nasa chart ang konsulta sa app.",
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
        <label className="label" htmlFor="date">Petsa ng konsulta</label>
        <input className="input" id="date" name="date" type="date" defaultValue={date} required />
      </div>
      <div>
        <label className="label" htmlFor="appointmentId">Appointment (optional)</label>
        <select className="input" id="appointmentId" name="appointmentId" defaultValue={appointmentId ?? ""}>
          <option value="">Wala</option>
          {appointments.map((a) => (
            <option key={a.id} value={a.id}>{a.label}</option>
          ))}
        </select>
      </div>
      <div className="md:col-span-2">
        <label className="label" htmlFor="note">Maikling label (optional)</label>
        <input className="input" id="note" name="note" maxLength={300} defaultValue={note ?? ""} placeholder="Hal. Follow-up, BP check" />
      </div>
      <div className="grid gap-3 md:col-span-2 md:grid-cols-2 xl:grid-cols-3">
        {(Object.keys(CHART_KINDS) as ChartKind[]).map((k, i) => (
          <div key={k} className="rounded-lg border border-dashed border-slate-300 p-3">
            <label className="label" htmlFor={chartField(k)}>{i + 1}. {CHART_ICONS[k]} {CHART_KINDS[k]}</label>
            <CameraCapture name={cameraField(k)} />
            <p className="muted mt-2 text-xs">{PDF_ONLY_KINDS.includes(k) ? "o pumili ng PDF:" : "o pumili ng file (hiwalay, hindi isasama sa PDF):"}</p>
            <input className="input" id={chartField(k)} name={chartField(k)} type="file" multiple accept={PDF_ONLY_KINDS.includes(k) ? "application/pdf,image/jpeg,image/png" : CHART_ACCEPT} />
            <p className="muted mt-1 text-xs">{HINTS[k]}</p>
          </div>
        ))}
      </div>
      <div className="md:col-span-2">
        <button className="btn w-full sm:w-auto">{isNew ? "I-save sa chart" : "I-save"}</button>
        <p className="muted mt-2 text-xs">Ang mga picture mula sa camera o gallery ay nagiging isang PDF bawat section. JPG, PNG o PDF lang, hanggang 10 MB bawat file. Encrypted, at si Doc at ang Owner lang ang nakakakita.</p>
      </div>
    </form>
  );
}
