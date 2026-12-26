import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/session";
import { getSetting } from "@/lib/settings";
import { ageFromBirthDate } from "@/lib/consult/ai";
import { todayManila } from "@/lib/time";
import { BackLink } from "@/components/ui";
import { PrintButton } from "@/components/PrintButton";
import { PatientChartForm, type PatientChartValues } from "@/components/PatientChartForm";

export const metadata = { title: "Patient chart · Clinica Medica 101" };
export const dynamic = "force-dynamic";

const SEX: Record<string, string> = { FEMALE: "Female", MALE: "Male", OTHER: "Other" };

/** "1990-05-14" → "May 14, 1990" (as a patient would write it on paper). */
function longDate(iso: string | null): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso ?? "";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/**
 * Owner, Dec 26 2026: printable Patient's Information chart with the waiver at the bottom (one A4 page).
 * Opened blank from Patients, or from a patient's page with the details the app already has filled in. Nothing here is saved.
 */
export default async function PatientChartFormPage({ searchParams }: { searchParams: Promise<{ patient?: string }> }) {
  const user = await requirePermission("leads:read");
  const { patient: patientId } = await searchParams;
  const [clinicName, clinicAddress, clinicPhone] = await Promise.all([getSetting("clinicName"), getSetting("clinicAddress"), getSetting("clinicPhone")]);
  let values: PatientChartValues = {};
  let back = { href: "/patients", label: "Patients" };
  if (patientId) {
    const p = await db.patient.findUnique({ where: { id: patientId } });
    if (p) {
      const age = ageFromBirthDate(p.birthDate, todayManila());
      values = {
        patientNo: p.patientNo,
        surname: p.lastName ?? "",
        firstName: p.firstName,
        birthDate: longDate(p.birthDate),
        age: age === null ? "" : String(age),
        sex: p.sex ? (SEX[p.sex] ?? "") : "",
        homeAddress: p.address ?? "",
        email: p.email ?? "",
        mobile: p.mobile ?? "",
        occupation: p.occupation ?? "",
        emergencyContact: p.emergencyContact ?? "",
      };
      back = { href: `/patients/${p.id}`, label: "Patient" };
      await audit({ userId: user.id, action: "EXPORT", entity: "Patient", entityId: p.id, detail: "patient chart form" });
    }
  }
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <BackLink href={back.href} label={back.label} />
        <div className="flex items-center gap-3">
          <p className="muted hidden sm:block">A4, isang pahina. Pirmahan ng pasyente ang waiver sa baba.</p>
          <PrintButton label="🖨 Print / Save as PDF" />
        </div>
      </div>
      <PatientChartForm clinicName={clinicName} clinicAddress={clinicAddress} clinicPhone={clinicPhone} values={values} />
    </>
  );
}
