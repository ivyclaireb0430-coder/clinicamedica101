import { RESETA_NUMBER_CODES } from "./EReseta";

/**
 * Owner, Dec 26 2026: printable Patient's Information chart with the clinic waiver at the bottom, on one A4 page.
 * Same fields and waiver text as the clinic's paper form, restyled with the app's brand kit (logo colours, rainbow strip, teal headings).
 * Printed blank for walk-ins, or with what the app already knows about a patient filled in.
 */

export type PatientChartValues = {
  surname?: string;
  firstName?: string;
  middleName?: string;
  birthDate?: string;
  age?: string;
  sex?: string;
  homeAddress?: string;
  email?: string;
  mobile?: string;
  occupation?: string;
  emergencyContact?: string;
  patientNo?: string;
};

export type PatientChartProps = {
  clinicName: string;
  clinicAddress: string;
  clinicPhone: string;
  values?: PatientChartValues;
};

/** The app's signature strip (emerald, sky, violet, rose, amber), as on the sidebar and phone nav. */
const RAINBOW = "linear-gradient(90deg,#10b981,#0ea5e9,#8b5cf6,#f43f5e,#f59e0b)";

function Field({ label, value, required, className = "", hint }: { label: string; value?: string; required?: boolean; className?: string; hint?: string }) {
  return (
    <div className={`flex min-w-0 flex-1 flex-col ${className}`}>
      <div className="flex min-w-0 items-end gap-1.5">
        {label && (
          <span className="shrink-0 whitespace-nowrap text-[12.5px] font-medium text-slate-700">
            {required && <span className="text-cm-red">*</span>}
            {label}
          </span>
        )}
        <span className="min-h-[20px] min-w-0 flex-1 truncate border-b border-slate-400 px-1 text-[13px] font-semibold leading-[20px] text-slate-900">{value || "\u00a0"}</span>
      </div>
      {hint && <span className="mt-0.5 pl-1 text-[10px] text-slate-500">{hint}</span>}
    </div>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex gap-5">{children}</div>;
}

function SectionTitle({ children, tone = "teal" }: { children: React.ReactNode; tone?: "teal" | "blue" }) {
  return (
    <div className="mb-1.5 flex items-center gap-2">
      <span className={`h-4 w-1.5 rounded-full ${tone === "teal" ? "bg-brand-600" : "bg-cm-blue"}`} aria-hidden="true" />
      <h2 className={`text-[13px] font-bold uppercase tracking-[0.12em] ${tone === "teal" ? "text-brand-700" : "text-cm-navy"}`}>{children}</h2>
      <span className="h-px flex-1 bg-slate-200" aria-hidden="true" />
    </div>
  );
}

export function PatientChartForm({ clinicName, clinicAddress, clinicPhone, values: v = {} }: PatientChartProps) {
  const name = (clinicName || "Clinica Medica 101").trim();
  const tagline = name.match(/^Clinica Medica 101\s+(.+)$/i)?.[1] ?? "";
  return (
    <div className="chart-sheet relative isolate mx-auto flex w-full max-w-[210mm] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white px-[12mm] py-[10mm] text-slate-900 shadow-sm print:min-h-[268mm] print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
      <style>{"@page { size: A4 portrait; margin: 10mm 12mm; } @media print { .chart-sheet, .chart-sheet * { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }"}</style>
      {/* Faint logo behind the form, like the Rx. */}
      <img src="/brand/logo.png" alt="" aria-hidden="true" className="pointer-events-none absolute left-1/2 top-[55%] -z-10 w-[62%] -translate-x-1/2 -translate-y-1/2 opacity-[0.05]" />

      {/* Letterhead */}
      <header className="flex items-center gap-4">
        <img src="/brand/logo.png" alt="Clinica Medica 101 logo" width={72} height={72} className="h-[72px] w-[72px] shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-[31px] font-bold leading-none tracking-tight" style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}>
            <span className="italic text-cm-blue">Clinica</span> <span className="text-cm-red">Medica</span> <span className="font-sans font-black text-slate-900" style={{ fontFamily: "Arial, Helvetica, sans-serif" }}>101</span>
          </p>
          {tagline && <p className="mt-1 text-[13px] font-semibold tracking-wide text-brand-700">{tagline}</p>}
          <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
            {clinicAddress}
            {clinicPhone && <span className="whitespace-nowrap"> · {clinicPhone}</span>}
          </p>
        </div>
        {/* Owner, Dec 26 2026: Doc's number codes, same as on the Rx pad: very small and in white, so they don't show. */}
        <span className="flex h-[72px] w-16 shrink-0 flex-wrap content-start justify-end gap-x-1 self-start text-right font-mono text-[4px] leading-[5px] text-white" aria-hidden="true">
          {RESETA_NUMBER_CODES.map((c) => (
            <span key={c} className="whitespace-nowrap">{c}</span>
          ))}
        </span>
        <div className="shrink-0 self-start text-right text-[11px] text-slate-600">
          <p className="font-medium">Patient No.</p>
          <p className="mt-1 min-w-[30mm] border-b border-slate-400 pb-0.5 text-center text-[13px] font-semibold text-slate-900">{v.patientNo || "\u00a0"}</p>
          <p className="mt-2 font-medium">Date</p>
          <p className="mt-1 min-w-[30mm] border-b border-slate-400 pb-0.5">{"\u00a0"}</p>
        </div>
      </header>
      <div className="mt-2.5 h-[5px] rounded-full" style={{ backgroundImage: RAINBOW }} aria-hidden="true" />

      <div className="mb-2 mt-2.5 flex items-baseline justify-between gap-3">
        <h1 className="text-[19px] font-bold tracking-wide text-cm-navy">Patient&rsquo;s Information</h1>
        <p className="text-[10.5px] text-slate-500">
          Fields with <span className="text-cm-red">*</span> are required. Please write clearly in print.
        </p>
      </div>

      {/* Patient's Information */}
      <section className="space-y-1.5">
        <SectionTitle>Personal details</SectionTitle>
        <Row>
          <Field label="Name:" required value={v.surname} hint="Surname" />
          <Field label="" value={v.firstName} hint="First Name" />
          <Field label="" value={v.middleName} hint="Middle Name" />
        </Row>
        <Row>
          <Field label="Birthdate:" required value={v.birthDate} className="flex-[1.6]" />
          <Field label="Age:" value={v.age} className="flex-[0.8]" />
          <Field label="Sex:" value={v.sex} className="flex-[0.8]" />
        </Row>
        <Row>
          <Field label="Height:" required />
          <Field label="Weight:" required />
          <Field label="Blood Type:" />
        </Row>
        <Row>
          <Field label="Marital Status:" />
          <Field label="No. of Children:" />
        </Row>
        <Row>
          <Field label="Occupation:" value={v.occupation} />
        </Row>
      </section>

      <section className="mt-3 space-y-1.5">
        <SectionTitle>Contact details</SectionTitle>
        <Row><Field label="Home Address:" value={v.homeAddress} /></Row>
        <Row><Field label="Business Address:" /></Row>
        <Row>
          <Field label="Home Tel. No.:" />
          <Field label="Business Tel. No.:" />
        </Row>
        <Row>
          <Field label="Email Address:" value={v.email} />
          <Field label="Mobile No.:" value={v.mobile} />
        </Row>
      </section>

      <section className="mt-3 space-y-1.5">
        <SectionTitle>In case of emergency, please notify</SectionTitle>
        <Row><Field label="Name:" value={v.emergencyContact} /></Row>
        <Row>
          <Field label="Relationship:" />
          <Field label="Contact Nos.:" />
        </Row>
        <Row><Field label="Address:" /></Row>
        <Row><Field label="Referred by:" /></Row>
      </section>

      {/* Waiver: the clinic's own wording, kept word for word. */}
      <section className="mt-4 rounded-xl border border-sky-200 bg-cm-sky/60 px-5 py-3.5">
        <div className="mb-1.5 flex items-center justify-center gap-3">
          <span className="h-px w-10 bg-cm-blue/40" aria-hidden="true" />
          <h2 className="text-[17px] font-bold tracking-wide text-cm-navy">Waiver Form</h2>
          <span className="h-px w-10 bg-cm-blue/40" aria-hidden="true" />
        </div>
        <div className="space-y-2 text-justify text-[11px] leading-[1.45] text-slate-800">
          <p>
            &ldquo;I, <span className="inline-block w-[62mm] border-b border-slate-500 align-bottom">{"\u00a0"}</span>, have personally subjected and voluntarily seek medical help and have
            fully recognized the medical expertise and medical treatment extended by the clinic. I recognized that the medical program involved in the whole processes for
            improved health and wellness is my own willingness and desire.&rdquo;
          </p>
          <p>That as a patient I have personally divulged all medical conditions that I have been through without any reservations for much needed medical attention.</p>
          <p>
            That Clinica Medica 101 will not be liable for any claims, demands, and causes of action as a result of my voluntary participation and obtain medical advices and
            help. Thus, issuance of medical abstract is also not applicable to our out patient set-up.
          </p>
          <p className="pt-1 font-bold uppercase tracking-wide text-cm-navy">I hereby affirm that I have read and fully understand the above statements.</p>
        </div>
        <div className="mt-3 grid grid-cols-[1.5fr_1fr] gap-x-8 gap-y-3 text-[11px] text-slate-600">
          <div><div className="h-6 border-b border-slate-500" /><p className="mt-1 text-center">Patient&rsquo;s Signature over Printed Name</p></div>
          <div><div className="h-6 border-b border-slate-500" /><p className="mt-1 text-center">Date</p></div>
          <div><div className="h-6 border-b border-slate-500" /><p className="mt-1 text-center">Guardian&rsquo;s Signature (if Minor)</p></div>
          <div><div className="h-6 border-b border-slate-500" /><p className="mt-1 text-center">Relationship to Patient</p></div>
        </div>
      </section>

      <footer className="mt-auto pt-2">
        <div className="h-[3px] rounded-full opacity-80" style={{ backgroundImage: RAINBOW }} aria-hidden="true" />
        <p className="mt-1.5 text-center text-[9.5px] text-slate-500">
          Your information is kept confidential under the Data Privacy Act of 2012 (RA 10173) and used only for your care at Clinica Medica 101.
        </p>
      </footer>
    </div>
  );
}
