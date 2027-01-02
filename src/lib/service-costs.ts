import { db } from "./db";
import { fifoNextUnitCost } from "./accounting-cogs";
import { salesGroupOf, salesVatClasses, splitSalesVat, type SalesVatClass } from "./accounting";

// Direct cost and gross profit per service (Owner, Jan 1 2027: "may mga direct cost ang services", the supplies and
// medicines each one uses). Each service lists its supplies from Inventory and how much one service uses.
// Doctor and nurse are on a fixed daily rate, so they are not part of a service's direct cost.
// Amounts in centavos.

type Named = { id: string; matchText: string };

/** Which service a charge description or session modality belongs to: the longest matching text wins. */
export function matchService<T extends Named>(text: string, services: T[]): T | null {
  const t = text.toLowerCase();
  let best: T | null = null;
  for (const s of services) {
    const m = s.matchText.trim().toLowerCase();
    if (m && t.includes(m) && (!best || m.length > best.matchText.trim().length)) best = s;
  }
  return best;
}

/** Direct cost of one service from its supplies: Σ qty × unit cost (centavos per unit). */
export function directCost(supplies: { qty: number; unitCost: number }[]): number {
  return Math.round(supplies.reduce((s, x) => s + x.qty * x.unitCost, 0));
}

/** Net of VAT (centavos) for one billed amount in whole pesos, using the fee group's VAT setting. */
export function netOfVat(billedPhp: number, group: string, classes: Record<string, SalesVatClass>): number {
  return splitSalesVat([{ group, billedPhp }], classes).net;
}

const MOVE_SELECT = { type: true, qty: true, date: true, unitCostPhp: true, totalCostPhp: true, createdAt: true } as const;

/** Services with their supplies, each supply priced at today's FIFO cost. */
export async function servicesWithCost(asOf: string) {
  const services = await db.serviceCost.findMany({
    orderBy: { name: "asc" },
    include: {
      supplies: {
        include: { item: { select: { id: true, name: true, unit: true, kind: true, costPhp: true, movements: { where: { voidedAt: null, date: { lte: asOf } }, select: MOVE_SELECT } } } },
      },
    },
  });
  return services.map((s) => {
    const supplies = s.supplies.map((x) => {
      const unitCost = fifoNextUnitCost(x.item.movements, x.item.costPhp, asOf);
      return { id: x.id, itemId: x.item.id, name: x.item.name, unit: x.item.unit, qty: x.qty, unitCost, cost: Math.round(x.qty * unitCost) };
    });
    return { id: s.id, name: s.name, matchText: s.matchText, pricePhp: s.pricePhp, seniorPricePhp: s.seniorPricePhp, active: s.active, notes: s.notes, supplies, unitCost: directCost(supplies) };
  });
}

/**
 * Per service for a period: how many were done, revenue (net of VAT), direct cost and gross profit.
 * A service is counted from charges (not packages) and from treatment sessions with no charge (used from a package,
 * whose revenue was counted when the package was sold).
 */
export async function serviceProfit(start: string, end: string) {
  const [services, charges, sessions, classes] = await Promise.all([
    servicesWithCost(end),
    db.charge.findMany({ where: { voidedAt: null, date: { gte: start, lte: end }, category: { not: "PACKAGE" } }, select: { category: true, description: true, amountPhp: true } }),
    db.treatmentSession.findMany({ where: { date: { gte: start, lte: end }, charge: null }, select: { modality: true } }),
    salesVatClasses(),
  ]);
  const active = services.filter((s) => s.active);
  const rows = new Map(active.map((s) => [s.id, { ...s, charged: 0, fromPackage: 0, revenue: 0 }]));
  let unmatchedRevenue = 0;
  for (const c of charges) {
    const s = matchService(c.description, active);
    const net = netOfVat(c.amountPhp, salesGroupOf(c), classes);
    if (!s) { unmatchedRevenue += net; continue; }
    const r = rows.get(s.id)!;
    r.charged++;
    r.revenue += net;
  }
  for (const x of sessions) {
    const s = matchService(x.modality, active);
    if (s) rows.get(s.id)!.fromPackage++;
  }
  const out = [...rows.values()].map((r) => {
    const count = r.charged + r.fromPackage;
    const cost = r.unitCost * count;
    const avgNet = r.charged ? Math.round(r.revenue / r.charged)
      : r.pricePhp != null ? netOfVat(r.pricePhp, "SESSION", classes)
      : r.seniorPricePhp != null ? netOfVat(r.seniorPricePhp, "SENIOR_PWD", classes)
      : null;
    return {
      ...r, count, cost, grossProfit: r.revenue - cost,
      unitNet: avgNet, unitGross: avgNet != null ? avgNet - r.unitCost : null,
      marginPct: avgNet ? Math.round(((avgNet - r.unitCost) / avgNet) * 100) : null,
    };
  });
  return { rows: out.sort((a, b) => b.grossProfit - a.grossProfit), unmatchedRevenue };
}

export const SENIOR_SUFFIX = " (Senior/PWD)";

/**
 * The clinic's price list for Billing and treatment plans: one entry per service and price. The senior/PWD entry
 * carries "(Senior/PWD)" in its name, so the charge is treated as VAT-exempt and no further discount is taken.
 */
export function priceOptions(services: { name: string; pricePhp: number | null; seniorPricePhp: number | null }[]) {
  const out: { value: string; pricePhp: number }[] = [];
  for (const s of services) {
    if (s.pricePhp != null) out.push({ value: s.name, pricePhp: s.pricePhp });
    if (s.seniorPricePhp != null) out.push({ value: s.name + SENIOR_SUFFIX, pricePhp: s.seniorPricePhp });
  }
  return out;
}

export async function priceList() {
  return priceOptions(await db.serviceCost.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { name: true, pricePhp: true, seniorPricePhp: true } }));
}
