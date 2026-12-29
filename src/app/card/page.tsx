import Link from "next/link";
import { BusinessCard } from "@/components/BusinessCard";

export const metadata = { title: "Dr. Irene Lim · Clinica Medica 101" };

// Public: Doc can show it on the phone, or send the link to a patient. No patient data here.
export default function CardPage() {
  return (
    <main className="mx-auto max-w-xl space-y-5 p-4 sm:p-6">
      <BusinessCard />
      <div className="grid grid-cols-2 gap-2">
        <a href="tel:+639228752899" className="btn">📞 Tumawag</a>
        <Link href="/start/consultation" className="btn">📅 Mag-book</Link>
      </div>
      <details className="card text-sm">
        <summary className="cursor-pointer font-medium">I-download o i-print</summary>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <a href="/business-card/card-front.png" download="dr-irene-lim-card-front.png" className="btn-secondary">Harap (picture)</a>
          <a href="/business-card/card-back.png" download="dr-irene-lim-card-back.png" className="btn-secondary">Likod (picture)</a>
          <a href="/business-card/card-print.pdf" download="dr-irene-lim-business-card-print.pdf" className="btn-secondary">Isang card (PDF pang-print)</a>
          <a href="/business-card/cards-A4-printable.pdf" download="dr-irene-lim-cards-A4-printable.pdf" className="btn-secondary">A4, 10 cards (PDF)</a>
        </div>
      </details>
    </main>
  );
}
