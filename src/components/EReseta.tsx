import type { RxLine } from "@/lib/consult/store";

export type ResetaProps = {
  clinicName: string;
  clinicAddress: string;
  clinicPhone: string;
  doctorName: string;
  licenseNo: string;
  ptrNo: string;
  s2No?: string;
  patientName: string;
  age: number | string | null;
  sex: string | null;
  date: string;
  lines: RxLine[];
  reference: string;
  address?: string;
  /** Online konsulta e-reseta (default) or a clinic Rx printed from the Reseta form and signed by hand. */
  online?: boolean;
  /** Extra instructions under the Rx lines, e.g. "Balik after 2 weeks". */
  notes?: string;
};

/**
 * Printable prescription on the Clinica Medica 101 letterhead, with room for Doc's signature at the bottom (Owner, Dec 8 2026).
 * Generic names first (Generics Act, RA 6675); never dangerous drugs through online konsulta.
 */
export function EReseta(p: ResetaProps) {
  const online = p.online ?? true;
  // Owner, Dec 8 2026: "Clinica Medica 101" on its own line, "Center for Integrative Medicine" below it.
  const name = (p.clinicName || "Clinica Medica 101").trim();
  const split = name.match(/^(Clinica Medica 101)\s+(.+)$/i);
  const brand = split ? split[1] : name;
  const tagline = split ? split[2] : "";
  const sex = p.sex ? p.sex.charAt(0) + p.sex.slice(1).toLowerCase() : "";
  return (
    <div className="mx-auto flex min-h-[8in] max-w-xl flex-col rounded-xl border border-slate-300 bg-white p-6 text-slate-900 print:min-h-[9.5in] print:max-w-none print:rounded-none print:border-0 print:p-0">
      <div className="flex items-center gap-3 border-b-2 border-brand-700 pb-2">
        <img src="/brand/logo.png" alt="" width={56} height={56} className="h-14 w-14 shrink-0" />
        <div className="min-w-0 flex-1 text-center">
          <p className="text-xl font-bold tracking-wide text-brand-800">{brand}</p>
          {tagline && <p className="text-sm font-semibold text-brand-700">{tagline}</p>}
          <p className="text-base font-semibold">{p.doctorName}</p>
          <p className="text-xs text-slate-600">{p.clinicAddress}{p.clinicPhone ? ` · ${p.clinicPhone}` : ""}</p>
        </div>
        <span className="w-14 shrink-0" aria-hidden="true" />
      </div>
      <div className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
        <p className="flex items-end gap-1"><span className="shrink-0 text-slate-500">Patient:</span> <b className="min-w-0 flex-1 border-b border-slate-500">{p.patientName || "\u00a0"}</b></p>
        <p><span className="text-slate-500">Date:</span> {p.date}</p>
        <p className="flex items-end gap-1"><span className="shrink-0 text-slate-500">Address:</span> <span className="min-w-0 flex-1 border-b border-slate-500">{p.address || "\u00a0"}</span></p>
        <p><span className="text-slate-500">Age/Sex:</span> {p.age || p.age === 0 ? p.age : "____"} / {sex || "____"}</p>
      </div>
      <p className="mt-4 font-serif text-4xl font-bold text-brand-700">℞</p>
      <ol className="mt-2 list-decimal space-y-3 pl-6 text-sm">
        {p.lines.map((r, i) => (
          <li key={i}>
            {/* Owner, Dec 8 2026: generic + strength, then (brand) with the quantity on the same line, then Sig. */}
            <p><b>{r.drug}</b> {r.form}{!r.brand && r.qty ? <span className="ml-2">#{r.qty}</span> : null}</p>
            {r.brand && <p>({r.brand}){r.qty ? <span className="ml-4">#{r.qty}</span> : null}</p>}
            {r.sig && <p>Sig: {r.sig}</p>}
          </li>
        ))}
      </ol>
      {p.notes && <p className="mt-4 whitespace-pre-wrap text-sm">{p.notes}</p>}
      <div className="mt-auto flex justify-end pt-16">
        <div className="w-72 text-center text-sm">
          <div className="h-14" aria-hidden="true" />
          <div className="border-t border-slate-500 pt-1">
            <p className="font-semibold">{p.doctorName}</p>
            <p className="text-[11px] text-slate-500">Signature over printed name</p>
          </div>
          <div className="mt-1 text-xs">
            <p>PRC License No. {p.licenseNo || "________"}</p>
            <p>PTR No. {p.ptrNo || "________"}</p>
          </div>
        </div>
      </div>
      {online ? (
        <p className="mt-6 text-[11px] text-slate-500">
          Electronic prescription from an online konsulta, reviewed and issued by the physician above. Ref. {p.reference}. Valid only for the patient named.
          Verify with the clinic{p.clinicPhone ? ` at ${p.clinicPhone}` : ""}.
        </p>
      ) : (
        <p className="mt-6 text-[11px] text-slate-500">Valid only for the patient named and with the physician&apos;s signature.{p.reference ? ` Ref. ${p.reference}.` : ""}</p>
      )}
    </div>
  );
}
