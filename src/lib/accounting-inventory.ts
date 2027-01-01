// Stock purchases come from Inventory (StockMovement, type PURCHASE), which owns that data.
// Agreed with the Inventory section: src/lib/inventory.ts exposes purchasesTotal(from, to) →
// { total, byKind: { MEDICINE, SUPPLY, PRODUCT } } in whole pesos, both dates inclusive, voided rows skipped.
// Until Inventory is in the app this returns zero with connected = false, and Accounting says so on screen.
// When Inventory lands, replace the body with:
//   const r = await purchasesTotal(start, end); return { connected: true, ...r };

export type InventoryPurchases = { connected: boolean; total: number; byKind: Record<string, number> };

export async function inventoryPurchases(_start: string, _end: string): Promise<InventoryPurchases> {
  return { connected: false, total: 0, byKind: {} };
}
