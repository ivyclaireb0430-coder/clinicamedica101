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
  /** Doc's signature (transparent PNG data URL), printed above her name (online e-reseta, and the clinic Rx when Doc ticks e-pirma). */
  signatureSrc?: string;
  /** Extra instructions under the Rx lines, e.g. "Balik after 2 weeks". */
  notes?: string;
};

/**
 * Owner, Dec 19 2026: Doc's number codes, printed very small and faint in the empty top-right corner of the letterhead
 * (the space that balances the logo), so they cover nothing on the Rx.
 */
export const RESETA_NUMBER_CODES = [
  "5207418",
  "11981",
  "41948871",
  "591 718 91 81 419",
  "714 273 21 893",
  "91688",
  "519 7148",
  "12311150115",
  "548491698719",
  "7714 273 21 893",
  "888",
];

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
    <div className="relative isolate mx-auto flex min-h-[8in] max-w-xl flex-col overflow-hidden rounded-xl border border-slate-300 bg-white p-6 text-slate-900 print:min-h-[190mm] print:max-w-none print:rounded-none print:border-0 print:p-0">
      {/* Owner, Dec 8 2026: the Rx prints on A5 paper. */}
      <style>{"@page { size: A5 portrait; margin: 8mm 9mm; }"}</style>
      {/* Owner, Dec 8 2026: faint clinic logo behind the Rx, and bigger text so it reads well on paper. */}
      <img src="/brand/logo.png" alt="" aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 -z-10 w-3/4 max-w-[26rem] -translate-x-1/2 -translate-y-1/2 opacity-[0.07]" />
      <div className="flex items-center gap-3 border-b-2 border-brand-700 pb-2">
        <img src="/brand/logo.png" alt="" width={56} height={56} className="h-16 w-16 shrink-0 print:h-14 print:w-14" />
        <div className="min-w-0 flex-1 text-center">
          <p className="text-2xl font-bold tracking-wide text-brand-800 print:text-2xl">{brand}</p>
          {tagline && <p className="text-base font-semibold text-brand-700 print:text-base">{tagline}</p>}
          <p className="text-sm text-slate-700 print:text-[13px] print:leading-tight">{p.clinicAddress}{p.clinicPhone ? ` · ${p.clinicPhone}` : ""}</p>
        </div>
        <span className="flex h-16 w-16 shrink-0 flex-wrap content-start justify-end gap-x-1 self-start text-right font-mono text-[4px] leading-[5px] text-slate-400 print:h-14 print:w-14 print:text-slate-500" aria-hidden="true">
          {RESETA_NUMBER_CODES.map((c) => (
            <span key={c} className="whitespace-nowrap">{c}</span>
          ))}
        </span>
      </div>
      <div className="mt-4 grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-base print:gap-x-3">
        <p className="flex items-end gap-1"><span className="shrink-0 text-slate-700">Patient:</span> <b className="min-w-0 flex-1 border-b border-slate-500">{p.patientName || "\u00a0"}</b></p>
        <p><span className="text-slate-700">Date:</span> {p.date}</p>
        <p className="flex items-end gap-1"><span className="shrink-0 text-slate-700">Address:</span> <span className="min-w-0 flex-1 border-b border-slate-500">{p.address || "\u00a0"}</span></p>
        <p><span className="text-slate-700">Age/Sex:</span> {p.age || p.age === 0 ? p.age : "____"} / {sex || "____"}</p>
      </div>
      <p className="mt-5 font-serif text-5xl font-bold text-brand-700">℞</p>
      <ol className="mt-2 list-decimal space-y-4 pl-10 text-lg leading-snug sm:pl-20 print:pl-12 print:text-lg">
        {p.lines.map((r, i) => (
          <li key={i}>
            {/* Owner, Dec 8 2026: generic + strength, then (brand) with the quantity on the same line, then Sig. */}
            <p><b>{r.drug}</b> {r.form}{!r.brand && r.qty ? <span className="ml-2">#{r.qty}</span> : null}</p>
            {r.brand && <p>({r.brand}){r.qty ? <span className="ml-4">#{r.qty}</span> : null}</p>}
            {r.sig && <p>Sig: {r.sig}</p>}
          </li>
        ))}
      </ol>
      {p.notes && <p className="mt-6 whitespace-pre-wrap pl-6 text-lg sm:pl-16 print:pl-10 print:text-lg">{p.notes}</p>}
      <div className="mt-auto flex justify-end pt-16 print:pt-8">
        <div className="w-64 text-center text-sm print:w-56">
          {p.signatureSrc ? (
            // Owner, Dec 16 2026: Doc's e-signature sits on the line, above her name.
            <div className="flex h-16 items-end justify-center">
              <img src={p.signatureSrc} alt={`Signature of ${p.doctorName}`} className="-mb-1 h-24 max-w-[11rem] object-contain object-bottom print:h-20" />
            </div>
          ) : (
            <div className="h-16" aria-hidden="true" />
          )}
          <div className="border-t border-slate-500 pt-1">
            <p className="font-semibold">{p.doctorName}</p>
          </div>
          {/* Owner, Dec 18 2026: gold clover (background removed) to the right of the PRC and PTR numbers. */}
          <div className="relative inline-block text-xs leading-snug">
            <p>PRC License No. {p.licenseNo || "________"}</p>
            <p>PTR No. {p.ptrNo || "________"}</p>
            <img src="/brand/gold-clover.png" alt="" aria-hidden="true" className="pointer-events-none absolute left-full top-1/2 ml-2 h-10 w-auto max-w-none -translate-y-1/2 print:h-9" />
          </div>
        </div>
      </div>
      {online ? (
        <p className="mt-6 text-xs text-slate-600">
          Electronic prescription from an online konsulta, reviewed and issued by the physician above. Ref. {p.reference}. Valid only for the patient named.
          Verify with the clinic{p.clinicPhone ? ` at ${p.clinicPhone}` : ""}.
        </p>
      ) : (
        <p className="mt-6 text-xs text-slate-600">Valid only for the patient named{p.signatureSrc ? "" : " and with the physician\u2019s signature"}.{p.reference ? ` Ref. ${p.reference}.` : ""}</p>
      )}
    </div>
  );
}
