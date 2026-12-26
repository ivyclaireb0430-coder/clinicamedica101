import Link from "next/link";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import { formatDate } from "@/lib/time";
import { EmptyState, PageHeader } from "@/components/ui";

export default async function PatientsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await requirePermission("leads:read");
  const { q } = await searchParams;
  const search = q?.trim();
  const patients = await db.patient.findMany({
    where: search
      ? { OR: [{ firstName: { contains: search, mode: "insensitive" as const } }, { lastName: { contains: search, mode: "insensitive" as const } }, { patientNo: { contains: search, mode: "insensitive" as const } }, { mobile: { contains: search, mode: "insensitive" as const } }] }
      : {},
    orderBy: { updatedAt: "desc" },
    take: 200,
    include: { _count: { select: { plans: true } } },
  });
  return (
    <>
      <PageHeader
        title="Patients"
        subtitle="Convert a lead to a patient from the lead's page (no re-typing), or add a patient chart by hand."
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/patients/chart-form" className="btn-secondary">🖨 Blank patient chart</Link>
            {can(user.role, "chart:add") && <Link href="/patients/new" className="btn">+ Add patient chart</Link>}
          </div>
        }
      />
      <form className="mb-4 flex gap-2" action="/patients">
        <input className="input" name="q" placeholder="Search name, CM number, or mobile" defaultValue={search} />
        <button className="btn-secondary">Search</button>
      </form>
      {patients.length === 0 ? (
        <EmptyState>Wala pang patients{search ? " na tugma" : ""}.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {patients.map((p) => (
            <li key={p.id}>
              <Link href={`/patients/${p.id}`} className="card flex items-center justify-between gap-3 p-3 hover:border-brand-500">
                <div className="min-w-0">
                  <div className="truncate font-medium">{p.firstName} {p.lastName}</div>
                  <div className="muted text-xs">{p.patientNo} · since {formatDate(p.createdAt)}{p.mobile ? ` · ${p.mobile}` : ""}</div>
                </div>
                {p._count.plans > 0 && <span className="badge">{p._count.plans} plan{p._count.plans > 1 ? "s" : ""}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
