import { CHART_ACCEPT } from "@/lib/chart";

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
      <div className="rounded-lg border border-dashed border-slate-300 p-3">
        <label className="label" htmlFor="chartFiles">📋 Chart notes ni Doc</label>
        <input className="input" id="chartFiles" name="chartFiles" type="file" multiple accept={CHART_ACCEPT} />
        <p className="muted mt-1 text-xs">Picture o scan ng notes. Puwedeng ilang pahina.</p>
      </div>
      <div className="rounded-lg border border-dashed border-slate-300 p-3">
        <label className="label" htmlFor="resetaFiles">℞ Reseta</label>
        <input className="input" id="resetaFiles" name="resetaFiles" type="file" multiple accept={CHART_ACCEPT} />
        <p className="muted mt-1 text-xs">Picture o scan ng reseta na binigay.</p>
      </div>
      <div className="md:col-span-2">
        <button className="btn w-full sm:w-auto">{isNew ? "I-save sa chart" : "I-save"}</button>
        <p className="muted mt-2 text-xs">JPG, PNG o PDF lang, hanggang 10 MB bawat file. Encrypted, at si Doc at ang Owner lang ang nakakakita.</p>
      </div>
    </form>
  );
}
