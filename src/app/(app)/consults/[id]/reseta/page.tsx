import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/session";
import { resetaProps } from "@/lib/consult/store";
import { EReseta } from "@/components/EReseta";
import { PrintButton } from "@/components/PrintButton";
import { BackLink } from "@/components/ui";

export const metadata = { title: "e-Reseta · Clinica Medica 101" };

/**
 * Owner, Dec 19 2026: two versions of the same Rx. "May pirma" (default) is the online e-reseta with Doc's e-signature;
 * "Walang pirma" is the clinic copy, printed blank at the signature line for Doc to sign by hand.
 */
export default async function DoctorResetaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pirma?: string }> }) {
  const user = await requirePermission("consult:review");
  const { id } = await params;
  const unsigned = (await searchParams).pirma === "wala";
  const s = await db.consultSession.findUnique({ where: { id } });
  if (!s?.prescriptionEnc) notFound();
  await audit({ userId: user.id, action: "EXPORT", entity: "ConsultSession", entityId: id, detail: unsigned ? "e-prescription (no signature)" : "e-prescription" });
  const props = await resetaProps(s);
  return (
    <>
      <div className="mb-3 flex items-center justify-between print:hidden">
        <BackLink href={`/consults/${id}`} label="Consult" />
        <PrintButton />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm print:hidden">
        <Link href={`/consults/${id}/reseta`} className={unsigned ? "btn-secondary" : "btn"} aria-current={unsigned ? undefined : "page"}>✍️ May pirma (online)</Link>
        <Link href={`/consults/${id}/reseta?pirma=wala`} className={unsigned ? "btn" : "btn-secondary"} aria-current={unsigned ? "page" : undefined}>Without signature (clinic copy)</Link>
        <span className="muted text-xs">{unsigned ? "Print it for Doc to sign." : "This is what the patient receives."}</span>
      </div>
      {unsigned ? <EReseta {...props} signatureSrc={undefined} online={false} /> : <EReseta {...props} />}
    </>
  );
}
