import { PAYMENT_KIND_LABELS, peso, type PaymentKind } from "@/lib/consult/payment";
import { submitConsultPayment } from "../actions";

type Payment = { id: string; kind: string; amountPhp: number; status: string; reference: string | null; rejectReason: string | null };

const NOTICE: Record<string, { tone: string; text: string }> = {
  sent: { tone: "bg-emerald-50 text-emerald-800", text: "Salamat po! Natanggap namin ang reference no. Iche-check ito ng clinic sa GCash." },
  ref: { tone: "bg-red-50 text-red-700", text: "Paki-upload po ang screenshot ng GCash resibo, o i-type ang reference no. (13 numero, nasa resibo ng GCash)." },
  file: { tone: "bg-red-50 text-red-700", text: "Larawan (JPG, PNG) o PDF lang po, hanggang 10 MB." },
  done: { tone: "bg-sky-50 text-sky-800", text: "Kumpirmado na po ang bayad na ito." },
};

/** GCash instructions and the reference-no. form, for each part of the konsulta that is not paid yet. */
export function PaymentCard({
  token,
  payments,
  gcash,
  notice,
  open,
  payFirst,
}: {
  token: string;
  payments: Payment[];
  gcash: { name: string; number: string; hasQr: boolean };
  notice?: string;
  open: boolean;
  payFirst: boolean;
}) {
  if (!payments.length) return null;
  const due = payments.filter((p) => p.status === "UNPAID" || p.status === "REJECTED");
  const pending = payments.filter((p) => p.status === "PENDING");
  const settled = payments.filter((p) => p.status === "CONFIRMED" || p.status === "WAIVED");
  const n = notice ? NOTICE[notice] : undefined;
  const total = due.reduce((a, p) => a + p.amountPhp, 0);

  return (
    <details id="bayad" className="card mb-3 space-y-3 text-sm" open={open || Boolean(n) || due.some((p) => p.status === "REJECTED")}>
      <summary className="cursor-pointer font-semibold">
        💳 Bayad sa GCash{" "}
        {due.length ? <span className="text-amber-700">· {peso(total)} pa</span> : pending.length ? <span className="text-amber-700">· iche-check pa</span> : <span className="text-emerald-700">· bayad na ✅</span>}
      </summary>
      {n && <p className={`rounded p-2 ${n.tone}`}>{n.text}</p>}
      {settled.map((p) => (
        <p key={p.id} className="rounded bg-emerald-50 p-2 text-emerald-900">
          ✅ {PAYMENT_KIND_LABELS[p.kind as PaymentKind] ?? p.kind}: {p.status === "WAIVED" ? "libre na po ito" : `${peso(p.amountPhp)}, kumpirmado na`}
        </p>
      ))}
      {pending.map((p) => (
        <p key={p.id} className="rounded bg-amber-50 p-2 text-amber-900">
          ⏳ {PAYMENT_KIND_LABELS[p.kind as PaymentKind] ?? p.kind} ({peso(p.amountPhp)}): natanggap na{p.reference ? ` ang ref no. ${p.reference}` : " ang screenshot"}. Iche-check pa ng clinic sa GCash.
        </p>
      ))}
      {due.length > 0 && (
        <>
          <div className="rounded-lg border border-sky-200 bg-sky-50 p-3">
            <p>
              Magpadala po ng <b className="text-base">{peso(total)}</b> sa GCash ng clinic
              {due.length > 1 ? ` (${due.map((p) => `${PAYMENT_KIND_LABELS[p.kind as PaymentKind] ?? p.kind} ${peso(p.amountPhp)}`).join(" + ")})` : ""}:
            </p>
            {gcash.hasQr && (
              <img src="/konsulta/gcash-qr" alt="GCash QR ng clinic" className="mx-auto my-2 h-56 w-56 rounded-lg border border-slate-200 bg-white object-contain" />
            )}
            {gcash.number ? (
              <p className="text-center">
                GCash: <b className="select-all text-base">{gcash.number}</b>
                {gcash.name && <><br />Pangalan: <b>{gcash.name}</b></>}
              </p>
            ) : !gcash.hasQr ? (
              <p className="text-slate-600">Ipapadala ng clinic ang GCash details. Puwede rin pong tumawag o mag-message sa clinic.</p>
            ) : null}
            <p className="mt-2 text-xs text-slate-600">
              Sa GCash app: <b>Pay QR</b> (i-scan o i-upload ang screenshot ng QR) o <b>Send Money</b> sa numero sa itaas. Itago ang resibo.
            </p>
          </div>
          <form action={submitConsultPayment.bind(null, token)} className="space-y-2">
            {due.filter((p) => p.status === "REJECTED").map((p) => (
              <p key={p.id} className="rounded bg-red-50 p-2 text-red-800">
                Hindi po tugma ang naunang bayad{due.length > 1 ? ` para sa ${PAYMENT_KIND_LABELS[p.kind as PaymentKind] ?? p.kind}` : ""}
                {p.rejectReason ? `: ${p.rejectReason}` : "."} Paki-check at ipadala ulit.
              </p>
            ))}
            <div>
              <label className="label" htmlFor="pay-proof">Screenshot ng GCash resibo</label>
              <input className="input" id="pay-proof" name="proof" type="file" accept="image/*,application/pdf" />
            </div>
            <details className="text-xs">
              <summary className="cursor-pointer text-slate-600">Walang screenshot? I-type ang reference no.</summary>
              <input className="input mt-1" id="pay-ref" name="reference" inputMode="numeric" maxLength={30} placeholder="hal. 1234 567 890123" aria-label="GCash reference no." />
            </details>
            <button className="btn w-full">Naipadala ko na ang {peso(total)}</button>
          </form>
          <p className="text-xs text-slate-500">
            {payFirst
              ? "Babasahin at sasagutin ni Doc ang inyong konsulta kapag na-confirm na ng clinic ang bayad. Ite-text namin kayo."
              : "Puwedeng bayaran ngayon o habang hinihintay ang sagot ni Doc."}
          </p>
        </>
      )}
    </details>
  );
}
