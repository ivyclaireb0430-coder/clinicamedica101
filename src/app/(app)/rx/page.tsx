import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/session";
import { ageFromBirthDate } from "@/lib/consult/ai";
import { readPrescription, resetaLetterhead, resetaSignature } from "@/lib/consult/store";
import { formatDate, todayManila } from "@/lib/time";
import { BackLink } from "@/components/ui";
import { RxForm, type RxPatient } from "./RxForm";

export const metadata = { title: "Prescription · Clinica Medica 101" };
export const dynamic = "force-dynamic";

/**
 * Owner, Dec 8 2026: a printable Rx form on the Clinica Medica 101 letterhead. Doc fills it in, prints it, and signs at the bottom.
 * Opened blank from the menu, or filled in from a patient or an online konsulta. Nothing typed here is saved.
 */
export default async function RxPage({ searchParams }: { searchParams: Promise<{ patient?: string; consult?: string }> }) {
  const user = await requirePermission("consult:review");
  const { patient: patientId, consult: consultId } = await searchParams;
  const head = { ...(await resetaLetterhead()), signatureSrc: await resetaSignature() };
  let start: RxPatient = { name: "", age: "", sex: "", address: "", lines: [] };
  let back: { href: string; label: string } | null = null;
  if (patientId) {
    const p = await db.patient.findUnique({ where: { id: patientId } });
    if (p) {
      start = {
        name: [p.firstName, p.lastName].filter(Boolean).join(" "),
        age: String(ageFromBirthDate(p.birthDate, todayManila()) ?? ""),
        sex: p.sex && p.sex !== "UNDISCLOSED" ? p.sex : "",
        address: p.address ?? "",
        lines: [],
      };
      back = { href: `/patients/${p.id}`, label: "Patient" };
      await audit({ userId: user.id, action: "EXPORT", entity: "Patient", entityId: p.id, detail: "reseta form" });
    }
  } else if (consultId) {
    const s = await db.consultSession.findUnique({ where: { id: consultId } });
    if (s) {
      start = {
        name: [s.firstName, s.lastName].filter(Boolean).join(" "),
        age: String(ageFromBirthDate(s.birthDate, todayManila()) ?? ""),
        sex: s.sex && s.sex !== "UNDISCLOSED" ? s.sex : "",
        address: "",
        lines: readPrescription(s),
      };
      back = { href: `/consults/${s.id}`, label: "Consult" };
      await audit({ userId: user.id, action: "EXPORT", entity: "ConsultSession", entityId: s.id, detail: "reseta form" });
    }
  }
  return (
    <>
      {back && (
        <div className="print:hidden">
          <BackLink href={back.href} label={back.label} />
        </div>
      )}
      <RxForm head={head} start={start} today={formatDate(new Date())} />
    </>
  );
}
