import { db } from "./db";

// Inventory at FIFO cost, as in the audited statements (Note 2.5 / Note 4): the oldest stock is taken to be used first,
// and cost of sales = beginning inventory + purchases - ending inventory. Reads Inventory's StockMovement; never writes it.
// Amounts are in centavos so unit costs like ₱12.50 stay exact.

export type CostMovement = { type: string; qty: number; date: string; unitCostPhp: number | null; totalCostPhp: number | null; createdAt: Date };

/**
 * Value of what is left of one item after all movements up to `asOf` (inclusive), FIFO.
 * Stock added without a purchase cost (opening stock, count adjustments) uses the item's last cost.
 * Stock taken out beyond what is on hand is ignored, like Inventory does.
 */
export function fifoValue(movements: CostMovement[], fallbackUnitCostPhp: number, asOf: string): number {
  const rows = movements.filter((m) => m.date <= asOf).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.getTime() - b.createdAt.getTime());
  const layers: { qty: number; unit: number }[] = []; // unit cost in centavos
  for (const m of rows) {
    if (m.qty > 0) {
      const unit =
        m.type === "PURCHASE" && m.totalCostPhp != null ? (m.totalCostPhp * 100) / m.qty
        : m.unitCostPhp != null ? m.unitCostPhp * 100
        : fallbackUnitCostPhp * 100;
      layers.push({ qty: m.qty, unit });
    } else {
      let out = -m.qty;
      while (out > 0 && layers.length) {
        const take = Math.min(layers[0].qty, out);
        layers[0].qty -= take;
        out -= take;
        if (layers[0].qty === 0) layers.shift();
      }
    }
  }
  return Math.round(layers.reduce((s, l) => s + l.qty * l.unit, 0));
}

/** Total inventory value at the end of a date, all items, FIFO, centavos. */
export async function inventoryValueAt(asOf: string): Promise<number> {
  const items = await db.inventoryItem.findMany({
    select: { costPhp: true, movements: { where: { voidedAt: null, date: { lte: asOf } }, select: { type: true, qty: true, date: true, unitCostPhp: true, totalCostPhp: true, createdAt: true } } },
  });
  return items.reduce((s, i) => s + fifoValue(i.movements, i.costPhp, asOf), 0);
}
