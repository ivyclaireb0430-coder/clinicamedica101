// Stock purchases come from Inventory (StockMovement, type PURCHASE), which owns that data.
// purchasesTotal(from, to) → { total, byKind: { MEDICINE, SUPPLY, PRODUCT } } in whole pesos, both dates inclusive, voided rows skipped.
import { purchasesTotal } from "./inventory";

export type InventoryPurchases = { connected: boolean; total: number; byKind: Record<string, number> };

export async function inventoryPurchases(start: string, end: string): Promise<InventoryPurchases> {
  const r = await purchasesTotal(start, end);
  return { connected: true, total: r.total, byKind: { ...r.byKind } };
}
