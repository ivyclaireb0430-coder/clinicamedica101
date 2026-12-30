import { requireUser } from "@/lib/session";
import { PageHeader } from "@/components/ui";
import { BusinessCard } from "@/components/BusinessCard";
import { FlyerViewer } from "@/components/FlyerViewer";

const F = "/api/materials";

function Downloads({ items }: { items: [string, string][] }) {
  return (
    <div className="card text-sm">
      <div className="font-medium">I-download o i-print</div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {items.map(([file, label]) => (
          <a key={file} href={`${F}/${file}?download`} className="btn-secondary">{label}</a>
        ))}
      </div>
    </div>
  );
}

// Clinic staff only (inside the logged-in app). Patients and site visitors can't open this page or its files.
export default async function CardPage() {
  await requireUser();
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader title="Business card & flyer" subtitle="Card ni Doc at ang trifold flyer. Para sa clinic lang." />
      <section className="mx-auto max-w-xl space-y-4">
        <h2 className="text-lg font-semibold">Business card</h2>
        <BusinessCard />
        <Downloads items={[
          ["card-front.png", "Harap (picture)"],
          ["card-back.png", "Likod (picture)"],
          ["card-print.pdf", "Isang card (PDF pang-print)"],
          ["cards-A4-printable.pdf", "A4, 10 cards (PDF)"],
        ]} />
      </section>
      <section id="flyer" className="space-y-4">
        <h2 className="text-lg font-semibold">Trifold flyer</h2>
        <FlyerViewer />
        <Downloads items={[
          ["flyer-tl.pdf", "Taglish (PDF pang-print)"],
          ["flyer-en.pdf", "English (PDF pang-print)"],
          ["flyer-tl-outside.png", "Taglish labas (picture)"],
          ["flyer-tl-inside.png", "Taglish loob (picture)"],
          ["flyer-en-outside.png", "English outside (picture)"],
          ["flyer-en-inside.png", "English inside (picture)"],
        ]} />
      </section>
    </div>
  );
}
