import Link from "next/link";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { ITEM_KINDS, inventoryOverview, kindLabel, summarizePurchases } from "@/lib/inventory";
import { formatPhp, todayManila } from "@/lib/time";
import { EmptyState, PageHeader } from "@/components/ui";
import { createItem } from "./actions";
import { StatusPill } from "./StatusPill";

const isMonth = (v?: string) => Boolean(v && /^\d{4}-\d{2}$/.test(v));
const monthLabel = (m: string) => new Intl.DateTimeFormat("en-PH", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));
const shiftMonth = (m: string, by: number) => {
  const d = new Date(`${m}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 7);
};

export default async function InventoryPage({ searchParams }: {
  searchParams: Promise<{ tab?: string; kind?: string; q?: string; month?: string; new?: string; error?: string; archived?: string }>;
}) {
  const user = await requirePermission("inventory:read");
  const sp = await searchParams;
  const manage = can(user.role, "inventory:manage");
  const today = todayManila();
  const all = await inventoryOverview(today, { includeInactive: sp.archived === "1" });
  const alertCount = all.filter((i) => i.active && (i.status !== "OK" || i.expiring.length > 0)).length;
  const tabs = [
    { key: "stock", label: "Stock" },
    { key: "alerts", label: `Alerts${alertCount ? ` · ${alertCount}` : ""}` },
    ...(manage ? [{ key: "purchases", label: "Purchases" }] : []),
  ];
  const tab = tabs.find((t) => t.key === sp.tab)?.key ?? "stock";
  await audit({ userId: user.id, action: "VIEW", entity: "Inventory", detail: tab });

  return (
    <>
      <PageHeader
        title="Inventory"
        subtitle="Gamot, supplies sa treatment, at products na binebenta"
        action={manage ? <Link href="/inventory?new=1" className="btn">+ Add item</Link> : undefined}
      />
      {sp.error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{sp.error}</p>}
      {manage && sp.new && <NewItemForm />}
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map((t) => (
          <Link key={t.key} href={`/inventory?tab=${t.key}`} className={`shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${tab === t.key ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500"}`}>
            {t.label}
          </Link>
        ))}
      </div>
      {tab === "stock" && <Stock items={all} kind={sp.kind} q={sp.q} manage={manage} archived={sp.archived === "1"} />}
      {tab === "alerts" && <Alerts items={all.filter((i) => i.active)} />}
      {tab === "purchases" && manage && <Purchases month={isMonth(sp.month) ? sp.month! : today.slice(0, 7)} />}
    </>
  );
}

type Overview = Awaited<ReturnType<typeof inventoryOverview>>;

function Stock({ items, kind, q, manage, archived }: { items: Overview; kind?: string; q?: string; manage: boolean; archived: boolean }) {
  const needle = q?.trim().toLowerCase();
  const shown = items.filter((i) => (!kind || i.kind === kind) && (!needle || `${i.name} ${i.sku ?? ""}`.toLowerCase().includes(needle)));
  const totalValue = items.filter((i) => i.active).reduce((s, i) => s + i.valuePhp, 0);
  return (
    <div className="space-y-4">
      <form className="flex flex-wrap gap-2">
        <input type="hidden" name="tab" value="stock" />
        <input className="input max-w-xs" name="q" defaultValue={q} placeholder="Hanapin ang item" />
        <select className="input max-w-[12rem]" name="kind" defaultValue={kind ?? ""}>
          <option value="">Lahat</option>
          {ITEM_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
        </select>
        <button className="btn-secondary">Search</button>
        <Link href={archived ? "/inventory" : "/inventory?archived=1"} className="btn-secondary">{archived ? "Hide archived" : "Show archived"}</Link>
      </form>
      {manage && <p className="muted text-sm">Halaga ng stock (sa huling presyo ng bili): <span className="font-medium text-slate-900">{formatPhp(totalValue)}</span></p>}
      {shown.length === 0 ? (
        <EmptyState>{items.length === 0 ? "Wala pang item. I-add ang mga gamot, supplies at products." : "Walang tugma."}</EmptyState>
      ) : (
        <section className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500">
              <tr><th className="py-1">Item</th><th className="hidden sm:table-cell">Type</th><th className="text-right">On hand</th><th className="hidden sm:table-cell">Status</th>{manage && <th className="hidden text-right sm:table-cell">Cost</th>}<th className="hidden text-right sm:table-cell">Price</th></tr>
            </thead>
            <tbody>
              {shown.map((i) => (
                <tr key={i.id} className={`border-t border-slate-100 ${i.active ? "" : "opacity-50"}`}>
                  <td className="py-1.5 pr-2">
                    <Link href={`/inventory/${i.id}`} className="font-medium text-brand-700 hover:underline">{i.name}</Link>
                    {i.expiring.length > 0 && <span className="ml-2 badge bg-orange-100 text-orange-800">{i.expiring.some((l) => l.expired) ? "May expired" : "Malapit mag-expire"}</span>}
                    {!i.active && <span className="muted ml-2 text-xs">archived</span>}
                    <div className="muted text-xs sm:hidden">{kindLabel(i.kind)}{i.pricePhp ? ` · ${formatPhp(i.pricePhp)}` : ""}</div>
                  </td>
                  <td className="hidden pr-2 sm:table-cell">{kindLabel(i.kind)}</td>
                  <td className="whitespace-nowrap pr-2 text-right font-medium">{i.qty} {i.unit}<div className="mt-0.5 sm:hidden"><StatusPill status={i.status} /></div></td>
                  <td className="hidden pr-2 sm:table-cell"><StatusPill status={i.status} /></td>
                  {manage && <td className="hidden pr-2 text-right sm:table-cell">{formatPhp(i.costPhp)}</td>}
                  <td className="hidden text-right sm:table-cell">{i.pricePhp ? formatPhp(i.pricePhp) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

function Alerts({ items }: { items: Overview }) {
  const low = items.filter((i) => i.status !== "OK");
  const expiring = items.flatMap((i) => i.expiring.map((l) => ({ item: i, lot: l }))).sort((a, b) => a.lot.expiresOn!.localeCompare(b.lot.expiresOn!));
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="card text-sm">
        <h2 className="mb-2">Kailangan nang umorder</h2>
        {low.length === 0 ? <p className="muted">Sapat ang lahat ng stock. 🎉</p> : (
          <ul className="divide-y divide-slate-100">
            {low.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-2 py-2">
                <Link href={`/inventory/${i.id}`} className="text-brand-700 hover:underline">{i.name}</Link>
                <span className="flex items-center gap-2"><span>{i.qty} {i.unit} (reorder at {i.reorderLevel})</span><StatusPill status={i.status} /></span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="card text-sm">
        <h2 className="mb-2">Expired o malapit mag-expire (60 araw)</h2>
        {expiring.length === 0 ? <p className="muted">Walang malapit mag-expire.</p> : (
          <ul className="divide-y divide-slate-100">
            {expiring.map(({ item, lot }) => (
              <li key={`${item.id}-${lot.movementId}`} className="flex items-center justify-between gap-2 py-2">
                <span>
                  <Link href={`/inventory/${item.id}`} className="text-brand-700 hover:underline">{item.name}</Link>
                  <span className="muted"> · {lot.remaining} {item.unit}{lot.lotNo ? ` · lot ${lot.lotNo}` : ""}</span>
                </span>
                <span className={lot.expired ? "font-medium text-red-700" : "text-orange-700"}>{lot.expired ? "Expired" : "Expires"} {lot.expiresOn}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

async function Purchases({ month }: { month: string }) {
  const from = `${month}-01`;
  const to = `${month}-31`;
  const rows = await db.stockMovement.findMany({
    where: { type: "PURCHASE", date: { gte: from, lte: to } },
    include: { item: { select: { id: true, name: true, kind: true, unit: true } } },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
  const sum = summarizePurchases(rows, from, to);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/inventory?tab=purchases&month=${shiftMonth(month, -1)}`} className="btn-secondary">←</Link>
        <span className="font-medium">{monthLabel(month)}</span>
        <Link href={`/inventory?tab=purchases&month=${shiftMonth(month, 1)}`} className="btn-secondary">→</Link>
      </div>
      <section className="card grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div><div className="muted">Total purchases</div><div className="text-2xl font-semibold">{formatPhp(sum.total)}</div></div>
        {ITEM_KINDS.map((k) => <div key={k.key}><div className="muted">{k.label}</div><div className="font-medium">{formatPhp(sum.byKind[k.key])}</div></div>)}
      </section>
      {rows.length === 0 ? <EmptyState>Walang delivery na na-record ngayong buwan.</EmptyState> : (
        <section className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500"><tr><th className="py-1">Date</th><th>Item</th><th className="text-right">Qty</th><th>Supplier</th><th>Invoice / OR</th><th className="text-right">Total</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={`border-t border-slate-100 ${r.voidedAt ? "text-slate-400 line-through" : ""}`}>
                  <td className="py-1 pr-2">{r.date}</td>
                  <td className="pr-2"><Link href={`/inventory/${r.item.id}`} className="hover:underline">{r.item.name}</Link></td>
                  <td className="pr-2 text-right">{r.qty} {r.item.unit}</td>
                  <td className="pr-2">{r.supplierName ?? "—"}</td>
                  <td className="pr-2">{r.invoiceNo ?? "—"}</td>
                  <td className="text-right">{formatPhp(r.totalCostPhp ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

function NewItemForm() {
  return (
    <section className="card mb-4 text-sm">
      <h2 className="mb-2">New item</h2>
      <form action={createItem} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className="col-span-2"><span className="label">Name</span><input className="input" name="name" required maxLength={100} placeholder="hal. Vitamin C 500mg, Syringe 3ml" /></label>
        <label><span className="label">Type</span>
          <select className="input" name="kind" defaultValue="MEDICINE">{ITEM_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select>
        </label>
        <label><span className="label">Unit</span><input className="input" name="unit" required maxLength={20} defaultValue="pc" /></label>
        <label><span className="label">Opening stock</span><input className="input" name="openingQty" type="number" min={0} step={1} defaultValue={0} /></label>
        <label><span className="label">Reorder at (low stock)</span><input className="input" name="reorderLevel" type="number" min={0} step={1} defaultValue={5} /></label>
        <label><span className="label">Cost per unit (₱)</span><input className="input" name="costPhp" type="number" min={0} step={1} defaultValue={0} /></label>
        <label><span className="label">Selling price (₱, optional)</span><input className="input" name="pricePhp" type="number" min={0} step={1} /></label>
        <label><span className="label">SKU / code (optional)</span><input className="input" name="sku" maxLength={40} /></label>
        <label className="col-span-2 sm:col-span-3"><span className="label">Notes (optional)</span><input className="input" name="notes" maxLength={300} /></label>
        <div className="col-span-2 flex items-end gap-2 sm:col-span-4">
          <button className="btn">Save item</button>
          <Link href="/inventory" className="btn-secondary">Cancel</Link>
        </div>
      </form>
    </section>
  );
}
