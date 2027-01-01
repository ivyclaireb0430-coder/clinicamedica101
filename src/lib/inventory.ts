import { db } from "./db";
import { addDays } from "./time";

// Inventory: medicines, treatment supplies and products for sale.
// Stock on hand = sum of non-voided StockMovement.qty (positive adds, negative removes). Whole pesos, "YYYY-MM-DD" dates.

export const ITEM_KINDS = [
  { key: "MEDICINE", label: "Medicine" },
  { key: "SUPPLY", label: "Treatment supply" },
  { key: "PRODUCT", label: "Product for sale" },
] as const;
export type ItemKind = (typeof ITEM_KINDS)[number]["key"];
export const ITEM_KIND_KEYS = ITEM_KINDS.map((k) => k.key) as [ItemKind, ...ItemKind[]];
export const kindLabel = (k: string) => ITEM_KINDS.find((x) => x.key === k)?.label ?? k;

export const MOVEMENT_TYPES = [
  { key: "PURCHASE", label: "Received (delivery)", sign: 1 },
  { key: "USE", label: "Used in clinic", sign: -1 },
  { key: "SALE", label: "Sold to patient", sign: -1 },
  { key: "EXPIRED", label: "Expired / damaged", sign: -1 },
  { key: "ADJUST", label: "Stock count adjustment", sign: 0 }, // either direction
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number]["key"];
export const movementLabel = (k: string) => MOVEMENT_TYPES.find((x) => x.key === k)?.label ?? k;

/** Days ahead that a lot counts as "expiring soon". */
export const EXPIRY_WARNING_DAYS = 60;

type Movement = { id?: string; type: string; qty: number; date: string; expiresOn?: string | null; lotNo?: string | null; voidedAt?: Date | null; createdAt?: Date };

const live = <T extends { voidedAt?: Date | null }>(rows: T[]) => rows.filter((m) => !m.voidedAt);

export function onHand(movements: Movement[]): number {
  return live(movements).reduce((sum, m) => sum + m.qty, 0);
}

export type StockStatus = "OUT" | "LOW" | "OK";
export function stockStatus(qty: number, reorderLevel: number): StockStatus {
  if (qty <= 0) return "OUT";
  if (qty <= reorderLevel) return "LOW";
  return "OK";
}

export type Lot = { movementId?: string; lotNo: string | null; expiresOn: string | null; receivedOn: string; remaining: number };

/**
 * What is left of each delivery, assuming stock that expires first is used first (lots with no expiry date last).
 * Stock taken out beyond what was received (e.g. opening stock entered as an adjustment) is ignored.
 */
export function lotsRemaining(movements: Movement[]): Lot[] {
  const rows = live(movements);
  const lots: Lot[] = rows
    .filter((m) => m.qty > 0)
    .map((m) => ({ movementId: m.id, lotNo: m.lotNo ?? null, expiresOn: m.expiresOn ?? null, receivedOn: m.date, remaining: m.qty }))
    .sort((a, b) => (a.expiresOn ?? "9999-12-31").localeCompare(b.expiresOn ?? "9999-12-31") || a.receivedOn.localeCompare(b.receivedOn));
  let out = rows.filter((m) => m.qty < 0).reduce((s, m) => s - m.qty, 0);
  for (const lot of lots) {
    const take = Math.min(lot.remaining, out);
    lot.remaining -= take;
    out -= take;
    if (out === 0) break;
  }
  return lots.filter((l) => l.remaining > 0);
}

/** Lots with stock left that are already expired or expire within `days` of today. */
export function expiringLots(lots: Lot[], today: string, days = EXPIRY_WARNING_DAYS): (Lot & { expired: boolean })[] {
  const limit = addDays(today, days);
  return lots
    .filter((l) => l.expiresOn && l.expiresOn <= limit)
    .map((l) => ({ ...l, expired: l.expiresOn! < today }));
}

type PurchaseRow = { totalCostPhp: number | null; date: string; voidedAt?: Date | null; type?: string; item: { kind: string } };

/** Pure part of purchasesTotal: sum purchases between two dates (both inclusive), split by item kind. */
export function summarizePurchases(rows: PurchaseRow[], from: string, to: string) {
  const byKind: Record<ItemKind, number> = { MEDICINE: 0, SUPPLY: 0, PRODUCT: 0 };
  let total = 0;
  for (const r of rows) {
    if (r.voidedAt || (r.type && r.type !== "PURCHASE") || r.date < from || r.date > to) continue;
    const amt = r.totalCostPhp ?? 0;
    total += amt;
    if (r.item.kind in byKind) byKind[r.item.kind as ItemKind] += amt;
  }
  return { total, byKind };
}

/**
 * Stock purchases (deliveries received) between two dates, both inclusive, whole pesos, voided rows skipped.
 * Used by Accounting as the "Inventory purchases" line of the profit and loss.
 */
export async function purchasesTotal(from: string, to: string) {
  const rows = await db.stockMovement.findMany({
    where: { type: "PURCHASE", voidedAt: null, date: { gte: from, lte: to } },
    select: { totalCostPhp: true, date: true, type: true, voidedAt: true, item: { select: { kind: true } } },
  });
  return summarizePurchases(rows, from, to);
}

/** Cost of stock used, sold or written off between two dates (at each item's last purchase cost). Whole pesos. */
export async function costOfGoodsUsed(from: string, to: string) {
  const rows = await db.stockMovement.findMany({
    where: { type: { in: ["USE", "SALE", "EXPIRED"] }, voidedAt: null, date: { gte: from, lte: to } },
    select: { qty: true, item: { select: { costPhp: true } } },
  });
  return rows.reduce((s, r) => s + -r.qty * r.item.costPhp, 0);
}

/** Every item with its stock on hand, status, value and the lots expiring soon. */
export async function inventoryOverview(today: string, opts: { includeInactive?: boolean } = {}) {
  const items = await db.inventoryItem.findMany({
    where: opts.includeInactive ? {} : { active: true },
    include: { movements: { where: { voidedAt: null }, select: { id: true, type: true, qty: true, date: true, expiresOn: true, lotNo: true } } },
    orderBy: [{ kind: "asc" }, { name: "asc" }],
  });
  return items.map(({ movements, ...item }) => {
    const qty = onHand(movements);
    const lots = lotsRemaining(movements);
    return {
      ...item,
      qty,
      status: stockStatus(qty, item.reorderLevel),
      valuePhp: Math.max(qty, 0) * item.costPhp,
      expiring: expiringLots(lots, today),
    };
  });
}

/** Stock on hand of one item, for checking before taking stock out. */
export async function itemOnHand(itemId: string) {
  const r = await db.stockMovement.aggregate({ where: { itemId, voidedAt: null }, _sum: { qty: true } });
  return r._sum.qty ?? 0;
}

/** Active items at or below their reorder level (for the menu badge). Two small queries, no per-movement loading. */
export async function lowStockCount() {
  const [items, sums] = await Promise.all([
    db.inventoryItem.findMany({ where: { active: true }, select: { id: true, reorderLevel: true } }),
    db.stockMovement.groupBy({ by: ["itemId"], where: { voidedAt: null }, _sum: { qty: true } }),
  ]);
  const qty = new Map(sums.map((s) => [s.itemId, s._sum.qty ?? 0]));
  return items.filter((i) => stockStatus(qty.get(i.id) ?? 0, i.reorderLevel) !== "OK").length;
}
