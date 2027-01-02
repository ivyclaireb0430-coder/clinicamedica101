import { erasePersonAction } from "@/app/(app)/settings/actions";

/** Owner-only: data-access export and erasure for one person. */
export function PrivacyBox({ patientId, leadId, confirmWord, showConfirmError }: { patientId?: string; leadId?: string; confirmWord: string; showConfirmError?: boolean }) {
  const q = patientId ? `patientId=${patientId}` : `leadId=${leadId}`;
  return (
    <section className="card space-y-3 text-sm">
      <h2>Privacy requests</h2>
      <p className="muted">For a person&apos;s request under the Data Privacy Act. This is recorded in the audit log.</p>
      <a href={`/api/privacy/export?${q}`} className="btn-secondary inline-block">Download all their data (JSON)</a>
      <details>
        <summary className="cursor-pointer font-medium text-red-700">Erase this person…</summary>
        <div className="mt-2 space-y-2">
          <p>
            This erases: health info, intake, assessments, treatment records, Messenger messages, files, and contact details.
            Receipts and payments stay (needed for the BIR) but without the name. This cannot be undone.
          </p>
          {showConfirmError && <p className="rounded bg-red-50 p-2 text-red-700">Type {confirmWord} exactly and enter the reason.</p>}
          <form action={erasePersonAction.bind(null, { patientId, leadId, confirmWord })} className="space-y-2">
            <input className="input" name="reason" required maxLength={100} placeholder="Reason, e.g. request by patient via email on Nov 3 (no health details)" />
            <input className="input" name="confirm" required placeholder={`Type ${confirmWord} to confirm`} autoComplete="off" />
            <button className="btn-danger">Erase permanently</button>
          </form>
        </div>
      </details>
    </section>
  );
}
