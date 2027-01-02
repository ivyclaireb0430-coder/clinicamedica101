import { confirmPayment, rejectPayment, waivePayment } from "@/app/(app)/consults/actions";
import { PAYMENT_STATUS_LABELS, PAYMENT_TONE, peso, type PaymentKind, type PaymentStatus } from "@/lib/consult/payment";
import { formatDateTime } from "@/lib/time";

const KIND_LABELS: Record<PaymentKind, string> = { CHAT: "Chat consult", VIDEO: "Video call add-on" };

export type PaymentRow = {
  id: string;
  kind: string;
  amountPhp: number;
  status: string;
  reference: string | null;
  proofKey: string | null;
  submittedAt: Date | null;
  reviewedAt: Date | null;
  rejectReason: string | null;
  billingPaymentId: string | null;
};

/** One GCash payment of a konsulta, with Confirm / Not found / Free for staff. Never shows health details. */
export function ConsultPaymentRow({ p, back, canWrite, canWaive }: { p: PaymentRow; back: string; canWrite: boolean; canWaive: boolean }) {
  const open = p.status !== "CONFIRMED" && p.status !== "WAIVED";
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{KIND_LABELS[p.kind as PaymentKind] ?? p.kind} · {peso(p.amountPhp)}</p>
        <span className={`badge ${PAYMENT_TONE[p.status as PaymentStatus] ?? ""}`}>{PAYMENT_STATUS_LABELS[p.status as PaymentStatus] ?? p.status}</span>
      </div>
      {p.reference && (
        <p>
          GCash ref no.: <b className="select-all font-mono">{p.reference}</b>
          {p.submittedAt && <span className="muted"> · {formatDateTime(p.submittedAt)}</span>}
        </p>
      )}
      {p.proofKey && (
        <a className="text-brand-700 underline" href={`/api/consult-payments/${p.id}`} target="_blank">🧾 View receipt screenshot</a>
      )}
      {p.status === "UNPAID" && <p className="muted">The patient has not sent a reference no. yet.</p>}
      {p.status === "REJECTED" && p.rejectReason && <p className="text-red-700">Patient was told: {p.rejectReason}</p>}
      {p.status === "CONFIRMED" && (
        <p className="muted">
          Confirmed{p.reviewedAt ? ` ${formatDateTime(p.reviewedAt)}` : ""}. {p.billingPaymentId ? "Already in Billing (with acknowledgement receipt)." : "No patient record yet, so it is not in a patient ledger."}
        </p>
      )}
      {canWrite && open && (
        <div className="flex flex-wrap gap-2">
          {p.status !== "UNPAID" && (
            <form action={confirmPayment.bind(null, p.id)}>
              <input type="hidden" name="back" value={back} />
              <button className="btn">✅ Received in GCash, confirm</button>
            </form>
          )}
          {p.status === "PENDING" && (
            <form action={rejectPayment.bind(null, p.id)} className="flex flex-1 gap-2">
              <input type="hidden" name="back" value={back} />
              <input className="input min-w-0 flex-1" name="reason" maxLength={200} placeholder="Reason shown to patient (e.g. kulang ang amount)" />
              <button className="btn-secondary">Not found</button>
            </form>
          )}
          {p.status === "UNPAID" && (
            <form action={confirmPayment.bind(null, p.id)}>
              <input type="hidden" name="back" value={back} />
              <button className="btn-secondary">Already paid (I saw it in GCash)</button>
            </form>
          )}
          {canWaive && (
            <form action={waivePayment.bind(null, p.id)}>
              <input type="hidden" name="back" value={back} />
              <button className="btn-secondary">Make it free</button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
