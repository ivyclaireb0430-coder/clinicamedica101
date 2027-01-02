import { db } from "./db";

// Inventory at FIFO cost, as in the audited statements (Note 2.5 / Note 4): the oldest stock is taken to be used first,
// and cost of sales = beginning inventory + purchases - ending inventory. Reads Inventory's StockMovement; never writes it.
// Amounts are in centavos so unit costs like ₱12.50 stay exact.

export type CostMovement = { type: string; qty: number; date: string; unitCostPhp: number | null; totalCostPhp: number | null; createdAt: Date };

export type FifoResult = {
  value: number; // what is left at the end, centavos
  /** FIFO cost of stock taken out between `from` and the end, by movement type (USE, SALE, EXPIRED, ADJUST). */
  outByType: Record<string, number>;
  /** Stock added between `from` and the end without a purchase (count adjustments), at cost. */
  addedWithoutPurchase: number;
};

/**
 * Runs one item's movements up to `asOf` (inclusive), FIFO: the oldest stock is used first.
 * Stock added without a purchase cost (opening stock, count adjustments) uses the item's last cost.
 * Stock taken out beyond what is on hand is ignored, like Inventory does.
 */
export function fifoRun(movements: CostMovement[], fallbackUnitCostPhp: number, asOf: string, from = "0000-00-00"): FifoResult {
  const rows = movements.filter((m) => m.date <= asOf).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.getTime() - b.createdAt.getTime());
  const layers: { qty: number; unit: number }[] = []; // unit cost in centavos
  const outByType: Record<string, number> = {};
  let addedWithoutPurchase = 0;
  for (const m of rows) {
    const inWindow = m.date >= from;
    if (m.qty > 0) {
      const purchase = m.type === "PURCHASE" && m.totalCostPhp != null;
      const unit = purchase ? (m.totalCostPhp! * 100) / m.qty : m.unitCostPhp != null ? m.unitCostPhp * 100 : fallbackUnitCostPhp * 100;
      layers.push({ qty: m.qty, unit });
      if (inWindow && m.type !== "PURCHASE") addedWithoutPurchase += m.qty * unit;
    } else {
      let out = -m.qty;
      let cost = 0;
      while (out > 0 && layers.length) {
        const take = Math.min(layers[0].qty, out);
        cost += take * layers[0].unit;
        layers[0].qty -= take;
        out -= take;
        if (layers[0].qty === 0) layers.shift();
      }
      if (inWindow) outByType[m.type] = (outByType[m.type] ?? 0) + cost;
    }
  }
  const round = (n: number) => Math.round(n);
  return {
    value: round(layers.reduce((s, l) => s + l.qty * l.unit, 0)),
    outByType: Object.fromEntries(Object.entries(outByType).map(([k, v]) => [k, round(v)])),
    addedWithoutPurchase: round(addedWithoutPurchase),
  };
}

/** Value of what is left of one item at the end of `asOf`, FIFO, centavos. */
export function fifoValue(movements: CostMovement[], fallbackUnitCostPhp: number, asOf: string): number {
  return fifoRun(movements, fallbackUnitCostPhp, asOf).value;
}

const MOVE_SELECT = { type: true, qty: true, date: true, unitCostPhp: true, totalCostPhp: true, createdAt: true } as const;

/** Total inventory value at the end of a date, all items, FIFO, centavos. */
export async function inventoryValueAt(asOf: string): Promise<number> {
  const items = await db.inventoryItem.findMany({ select: { costPhp: true, movements: { where: { voidedAt: null, date: { lte: asOf } }, select: MOVE_SELECT } } });
  return items.reduce((s, i) => s + fifoValue(i.movements, i.costPhp, asOf), 0);
}

/**
 * Stock for a period, FIFO, centavos: beginning and ending value, purchases, and what was taken out split into
 * goods sold (cost of sales), supplies and medicines used in services (cost of service), and losses
 * (expired, damaged, count differences; net of stock found in a count).
 */
export async function inventoryForPeriod(start: string, end: string) {
  const items = await db.inventoryItem.findMany({ select: { costPhp: true, movements: { where: { voidedAt: null, date: { lte: end } }, select: MOVE_SELECT } } });
  const beforeStart = (d: string) => d < start;
  let begin = 0, endValue = 0, sold = 0, used = 0, losses = 0;
  for (const i of items) {
    begin += fifoValue(i.movements.filter((m) => beforeStart(m.date)), i.costPhp, "9999-12-31");
    const r = fifoRun(i.movements, i.costPhp, end, start);
    endValue += r.value;
    sold += r.outByType.SALE ?? 0;
    used += r.outByType.USE ?? 0;
    losses += (r.outByType.EXPIRED ?? 0) + (r.outByType.ADJUST ?? 0) - r.addedWithoutPurchase;
  }
  return { begin, end: endValue, sold, used, losses };
}

/** What the next unit taken out would cost under FIFO (the oldest stock left), centavos. Falls back to the item's last cost. */
export function fifoNextUnitCost(movements: CostMovement[], fallbackUnitCostPhp: number, asOf: string): number {
  const rows = movements.filter((m) => m.date <= asOf).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.getTime() - b.createdAt.getTime());
  const layers: { qty: number; unit: number }[] = [];
  for (const m of rows) {
    if (m.qty > 0) {
      const unit = m.type === "PURCHASE" && m.totalCostPhp != null ? (m.totalCostPhp * 100) / m.qty : m.unitCostPhp != null ? m.unitCostPhp * 100 : fallbackUnitCostPhp * 100;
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
  return Math.round(layers.length ? layers[0].unit : fallbackUnitCostPhp * 100);
}
