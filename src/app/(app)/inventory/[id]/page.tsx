import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { ITEM_KINDS, expiringLots, kindLabel, lotsRemaining, movementLabel, onHand, stockStatus } from "@/lib/inventory";
import { formatPhp, todayManila } from "@/lib/time";
import { BackLink, PageHeader } from "@/components/ui";
import { countStock, receiveStock, setItemActive, takeOutStock, updateItem, voidMovement } from "../actions";
import { StatusPill } from "../StatusPill";

const MSG: Record<string, string> = {
  created: "Item added.", updated: "Saved.", received: "Delivery recorded.", used: "Recorded as used.", expired: "Recorded as expired / damaged.",
  counted: "Stock count saved.", countok: "Tama ang bilang, walang binago.", void: "Voided.", archived: "Item archived.", restored: "Item restored.",
};

export default async function ItemPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const user = await requirePermission("inventory:read");
  const { id } = await params;
  const sp = await searchParams;
  const item = await db.inventoryItem.findUnique({
    where: { id },
    include: { movements: { orderBy: [{ date: "desc" }, { createdAt: "desc" }] } },
  });
  if (!item) notFound();
  const manage = can(user.role, "inventory:manage");
  const write = can(user.role, "inventory:write");
  await audit({ userId: user.id, action: "VIEW", entity: "InventoryItem", entityId: id });

  const today = todayManila();
  const qty = onHand(item.movements);
  const status = stockStatus(qty, item.reorderLevel);
  const lots = lotsRemaining(item.movements);
  const soon = new Set(expiringLots(lots, today).map((l) => l.movementId));

  return (
    <>
      <BackLink href="/inventory" label="Inventory" />
      <PageHeader title={item.name} subtitle={`${kindLabel(item.kind)}${item.sku ? ` · ${item.sku}` : ""}${item.active ? "" : " · archived"}`} />
      {sp.saved && MSG[sp.saved] && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{MSG[sp.saved]}</p>}
      {sp.error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{sp.error}</p>}

      <section className="card mb-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
        <div><div className="muted">On hand</div><div className="text-2xl font-semibold">{qty} <span className="text-base font-normal">{item.unit}</span></div></div>
        <div><div className="muted">Status</div><div className="mt-1"><StatusPill status={status} /></div></div>
        <div><div className="muted">Reorder at</div><div className="font-medium">{item.reorderLevel} {item.unit}</div></div>
        {manage && <div><div className="muted">Cost / unit</div><div className="font-medium">{formatPhp(item.costPhp)}</div></div>}
        <div><div className="muted">Selling price</div><div className="font-medium">{item.pricePhp ? formatPhp(item.pricePhp) : "—"}</div></div>
      </section>

      {lots.some((l) => l.expiresOn) && (
        <section className="card mb-4 text-sm">
          <h2 className="mb-2">Stock by expiry</h2>
          <ul className="divide-y divide-slate-100">
            {lots.map((l) => (
              <li key={l.movementId} className="flex justify-between gap-2 py-1.5">
                <span>{l.remaining} {item.unit}{l.lotNo ? ` · lot ${l.lotNo}` : ""} · received {l.receivedOn}</span>
                <span className={l.expiresOn && l.expiresOn < today ? "font-medium text-red-700" : soon.has(l.movementId) ? "text-orange-700" : "muted"}>
                  {l.expiresOn ? `${l.expiresOn < today ? "Expired" : "Expires"} ${l.expiresOn}` : "No expiry date"}
                </span>
              </li>
            ))}
          </ul>
          <p className="muted mt-2 text-xs">Ipinapalagay na ang mas maagang mag-expire ang unang nagagamit.</p>
        </section>
      )}

      {item.active && (write || manage) && (
        <div className="mb-4 grid gap-4 md:grid-cols-2">
          {manage && (
            <section className="card text-sm">
              <h2 className="mb-2">Receive delivery</h2>
              <form action={receiveStock.bind(null, id)} className="grid grid-cols-2 gap-2">
                <label><span className="label">Quantity ({item.unit})</span><input className="input" name="qty" type="number" min={1} step={1} required /></label>
                <label><span className="label">Total cost (₱)</span><input className="input" name="totalCostPhp" type="number" min={0} step={1} required /></label>
                <label><span className="label">Date received</span><input className="input" name="date" type="date" defaultValue={today} required /></label>
                <label><span className="label">Expiry date</span><input className="input" name="expiresOn" type="date" /></label>
                <label><span className="label">Supplier</span><input className="input" name="supplierName" maxLength={80} /></label>
                <label><span className="label">Invoice / OR no.</span><input className="input" name="invoiceNo" maxLength={40} /></label>
                <label><span className="label">Lot / batch no.</span><input className="input" name="lotNo" maxLength={40} /></label>
                <label><span className="label">Note</span><input className="input" name="note" maxLength={200} /></label>
                <button className="btn col-span-2">Save delivery</button>
              </form>
              <p className="muted mt-2 text-xs">Ang total cost ay lalabas sa Accounting bilang inventory purchase.</p>
            </section>
          )}
          <div className="space-y-4">
            <section className="card text-sm">
              <h2 className="mb-2">Use or write off</h2>
              <form action={takeOutStock.bind(null, id)} className="grid grid-cols-2 gap-2">
                <label><span className="label">What happened</span>
                  <select className="input" name="type" defaultValue="USE">
                    <option value="USE">Nagamit sa clinic</option>
                    <option value="EXPIRED">Expired / sira</option>
                  </select>
                </label>
                <label><span className="label">Quantity ({item.unit})</span><input className="input" name="qty" type="number" min={1} step={1} required defaultValue={1} /></label>
                <label><span className="label">Date</span><input className="input" name="date" type="date" defaultValue={today} required /></label>
                <label><span className="label">Note (walang pangalan o sakit ng pasyente)</span><input className="input" name="note" maxLength={200} /></label>
                <button className="btn col-span-2">Save</button>
              </form>
              <p className="muted mt-2 text-xs">Para ibenta sa pasyente: Patients → pasyente → Billing → Sell product, para kasama sa bill niya.</p>
            </section>
            {manage && (
              <section className="card text-sm">
                <h2 className="mb-2">Stock count</h2>
                <form action={countStock.bind(null, id)} className="grid grid-cols-2 gap-2">
                  <label><span className="label">Actual count ({item.unit})</span><input className="input" name="counted" type="number" min={0} step={1} required defaultValue={Math.max(qty, 0)} /></label>
                  <label><span className="label">Note</span><input className="input" name="note" maxLength={200} placeholder="hal. Monthly count" /></label>
                  <button className="btn-secondary col-span-2">Save count</button>
                </form>
              </section>
            )}
          </div>
        </div>
      )}

      <section className="card mb-4 overflow-x-auto text-sm">
        <h2 className="mb-2">History</h2>
        {item.movements.length === 0 ? <p className="muted">Wala pang galaw.</p> : (
          <table className="w-full">
            <thead className="text-left text-slate-500"><tr><th className="py-1">Date</th><th>What</th><th className="text-right">Qty</th><th>Details</th>{manage && <th />}</tr></thead>
            <tbody>
              {item.movements.slice(0, 300).map((m) => (
                <tr key={m.id} className={`border-t border-slate-100 align-top ${m.voidedAt ? "text-slate-400" : ""}`}>
                  <td className="py-1.5 pr-2">{m.date}</td>
                  <td className="pr-2">{movementLabel(m.type)}</td>
                  <td className={`pr-2 text-right font-medium ${m.voidedAt ? "line-through" : m.qty > 0 ? "text-emerald-700" : "text-red-700"}`}>{m.qty > 0 ? "+" : ""}{m.qty}</td>
                  <td className="pr-2">
                    {[
                      manage && m.totalCostPhp != null && formatPhp(m.totalCostPhp),
                      m.supplierName, m.invoiceNo && `Inv ${m.invoiceNo}`, m.lotNo && `Lot ${m.lotNo}`, m.expiresOn && `Exp ${m.expiresOn}`,
                      m.type === "SALE" && "sa bill ng pasyente", m.note,
                    ].filter(Boolean).join(" · ") || "—"}
                    {m.voidedAt && <div className="text-xs">Void: {m.voidReason}</div>}
                  </td>
                  {manage && (
                    <td>
                      {!m.voidedAt && m.type !== "SALE" && (
                        <details>
                          <summary className="muted cursor-pointer text-xs">Void</summary>
                          <form action={voidMovement.bind(null, m.id)} className="mt-1 flex gap-2">
                            <input className="input" name="reason" required placeholder="Reason" />
                            <button className="btn-danger shrink-0">Void</button>
                          </form>
                        </details>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {manage && (
        <section className="card text-sm">
          <details>
            <summary className="cursor-pointer font-medium">Edit item</summary>
            <form action={updateItem.bind(null, id)} className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="col-span-2"><span className="label">Name</span><input className="input" name="name" required maxLength={100} defaultValue={item.name} /></label>
              <label><span className="label">Type</span>
                <select className="input" name="kind" defaultValue={item.kind}>{ITEM_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select>
              </label>
              <label><span className="label">Unit</span><input className="input" name="unit" required maxLength={20} defaultValue={item.unit} /></label>
              <label><span className="label">Reorder at</span><input className="input" name="reorderLevel" type="number" min={0} step={1} defaultValue={item.reorderLevel} /></label>
              <label><span className="label">Cost per unit (₱)</span><input className="input" name="costPhp" type="number" min={0} step={1} defaultValue={item.costPhp} /></label>
              <label><span className="label">Selling price (₱)</span><input className="input" name="pricePhp" type="number" min={0} step={1} defaultValue={item.pricePhp ?? undefined} /></label>
              <label><span className="label">SKU / code</span><input className="input" name="sku" maxLength={40} defaultValue={item.sku ?? ""} /></label>
              <label className="col-span-2 sm:col-span-4"><span className="label">Notes</span><input className="input" name="notes" maxLength={300} defaultValue={item.notes ?? ""} /></label>
              <input type="hidden" name="active" value={item.active ? "on" : "off"} />
              <button className="btn col-span-2 sm:col-span-1">Save changes</button>
            </form>
          </details>
          <form action={setItemActive.bind(null, id, !item.active)} className="mt-3">
            <button className="btn-secondary">{item.active ? "Archive item (hindi na ginagamit)" : "Restore item"}</button>
          </form>
        </section>
      )}
      <p className="muted mt-4 text-xs"><Link href="/inventory?tab=alerts" className="underline">See all alerts</Link></p>
    </>
  );
}
