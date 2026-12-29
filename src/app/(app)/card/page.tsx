import { requireUser } from "@/lib/session";
import { PageHeader } from "@/components/ui";
import { BusinessCard } from "@/components/BusinessCard";

const F = "/api/business-card";

// Clinic staff only (inside the logged-in app). Patients and site visitors can't open this page or its files.
export default async function CardPage() {
  await requireUser();
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <PageHeader title="Business card" subtitle="Card ni Doc, harap at likod (services). Para sa clinic lang." />
      <BusinessCard />
      <div className="card text-sm">
        <div className="font-medium">I-download o i-print</div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <a href={`${F}/card-front.png?download`} className="btn-secondary">Harap (picture)</a>
          <a href={`${F}/card-back.png?download`} className="btn-secondary">Likod (picture)</a>
          <a href={`${F}/card-print.pdf?download`} className="btn-secondary">Isang card (PDF pang-print)</a>
          <a href={`${F}/cards-A4-printable.pdf?download`} className="btn-secondary">A4, 10 cards (PDF)</a>
        </div>
      </div>
    </div>
  );
}
