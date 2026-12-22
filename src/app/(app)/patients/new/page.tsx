import Link from "next/link";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { BackLink, PageHeader } from "@/components/ui";
import { createPatientForChart } from "../chart-actions";

type Sp = { error?: string; dup?: string; firstName?: string; lastName?: string; birthDate?: string; sex?: string; mobile?: string; address?: string };

/** Owner, Dec 21 2026: add a patient chart by hand (walk-in, or an old paper chart), for the doctor and staff. */
export default async function NewPatientChart({ searchParams }: { searchParams: Promise<Sp> }) {
  await requirePermission("chart:add");
  const sp = await searchParams;
  const dup = sp.dup ? await db.patient.findUnique({ where: { id: sp.dup } }) : null;
  const f = (name: keyof Sp, label: string, type = "text", required = false) => (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <input className="input" id={name} name={name} type={type} defaultValue={sp[name] ?? ""} required={required} />
    </div>
  );
  return (
    <>
      <BackLink href="/patients" label="Patients" />
      <PageHeader title="Bagong patient chart" subtitle="Para sa pasyenteng wala pa sa app (walk-in o lumang papel na chart). Susunod: i-upload ang chart." />
      {sp.error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{sp.error}</p>}
      {dup && (
        <div className="mb-3 space-y-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          <p>
            May pasyente na pong <b>{dup.firstName} {dup.lastName}</b> ({dup.patientNo}{dup.birthDate ? `, ${dup.birthDate}` : ""}{dup.mobile ? `, ${dup.mobile}` : ""}).
            Kung siya rin ito, doon na lang mag-upload para iisa ang chart niya.
          </p>
          <Link href={`/patients/${dup.id}/chart/new`} className="btn">I-upload sa chart ni {dup.firstName}</Link>
        </div>
      )}
      <form action={createPatientForChart} className="card grid gap-3 sm:grid-cols-2">
        {f("firstName", "First name", "text", true)}
        {f("lastName", "Last name")}
        {f("birthDate", "Birthday", "date")}
        <div>
          <label className="label" htmlFor="sex">Sex</label>
          <select className="input" id="sex" name="sex" defaultValue={sp.sex ?? ""}>
            <option value="">—</option>
            <option value="FEMALE">Female</option>
            <option value="MALE">Male</option>
            <option value="OTHER">Other</option>
            <option value="UNDISCLOSED">Prefer not to say</option>
          </select>
        </div>
        {f("mobile", "Mobile", "tel")}
        {f("address", "Address")}
        <label className="flex items-start gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="privacyConsent" className="mt-1" />
          <span>Pumirma/pumayag ang pasyente sa privacy consent ng clinic.</span>
        </label>
        {dup && <input type="hidden" name="force" value="1" />}
        <div className="sm:col-span-2">
          <button className="btn">{dup ? "Ibang pasyente ito, gumawa ng bago" : "Susunod: i-upload ang chart"}</button>
        </div>
      </form>
    </>
  );
}
