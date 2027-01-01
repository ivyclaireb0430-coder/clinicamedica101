import { db } from "./db";
import { addDays, manilaToUtc } from "./time";
import { CHARGE_CATEGORIES, monthRange, sumBy } from "./billing";
import { inventoryPurchases } from "./accounting-inventory";

// Clinica Medica 101 Inc. is a VAT-registered domestic corporation (BIR COR, RDO 049).
// Patient fees are VAT inclusive (Owner, Jan 1 2027: "Yung singil sa konsulta vat inclusive na yun").
// Which fee categories carry VAT is a setting (see VAT_CLASS_DEFAULTS), because it is not settled for every service yet.
// These reports are working numbers for the clinic and its accountant, not BIR returns.

export const EXPENSE_CATEGORIES = [
  { key: "RENT", label: "Renta (rent)", ewt: 5 },
  { key: "SALARIES", label: "Sweldo at benefits (salaries, SSS, PhilHealth, Pag-IBIG)", ewt: null },
  { key: "PROFESSIONAL_FEES", label: "Professional fees (doctors, accountant, lawyer)", ewt: 10 },
  { key: "UTILITIES", label: "Kuryente at tubig (utilities)", ewt: null },
  { key: "COMMUNICATION", label: "Internet at phone", ewt: null },
  { key: "MARKETING", label: "Marketing at ads (Facebook ads, printing)", ewt: null },
  { key: "OFFICE_SUPPLIES", label: "Office supplies (hindi stock ng clinic)", ewt: null },
  { key: "REPAIRS", label: "Repairs at maintenance", ewt: null },
  { key: "EQUIPMENT", label: "Equipment at gamit", ewt: null },
  { key: "TAXES_LICENSES", label: "Taxes, permits at licenses", ewt: null },
  { key: "TRANSPORT", label: "Transportation at delivery", ewt: null },
  { key: "BANK_FEES", label: "Bank at GCash fees", ewt: null },
  { key: "SOFTWARE", label: "Software at subscriptions", ewt: null },
  { key: "OTHER", label: "Iba pa (other)", ewt: null },
] as const;
export const EXPENSE_CATEGORY_KEYS = EXPENSE_CATEGORIES.map((c) => c.key) as [string, ...string[]];
export const expenseCategoryLabel = (k: string) => EXPENSE_CATEGORIES.find((c) => c.key === k)?.label ?? k;

export const EXPENSE_METHODS = [
  { key: "CASH", label: "Cash" },
  { key: "GCASH", label: "GCash" },
  { key: "MAYA", label: "Maya" },
  { key: "BANK", label: "Bank transfer" },
  { key: "CHEQUE", label: "Cheque" },
  { key: "CARD", label: "Card" },
] as const;
export const EXPENSE_METHOD_KEYS = EXPENSE_METHODS.map((m) => m.key) as [string, ...string[]];
export const expenseMethodLabel = (k: string) => EXPENSE_METHODS.find((m) => m.key === k)?.label ?? k;

export const VAT_CLASSES = [
  { key: "VATABLE", label: "May VAT (VAT invoice)" },
  { key: "EXEMPT", label: "VAT-exempt" },
  { key: "ZERO", label: "Zero-rated" },
  { key: "NONE", label: "Walang VAT (non-VAT supplier o walang invoice)" },
] as const;
export type VatClass = (typeof VAT_CLASSES)[number]["key"];
export const VAT_CLASS_KEYS = VAT_CLASSES.map((v) => v.key) as [VatClass, ...VatClass[]];
export const vatClassLabel = (k: string) => VAT_CLASSES.find((v) => v.key === k)?.label ?? k;

/**
 * How a group of patient fees is treated for output VAT.
 * INCLUSIVE: the amount in Billing already has the 12% VAT inside it (online konsulta ₱500 / ₱1,000).
 * EXCLUSIVE: the amount in Billing is before VAT, and VAT is 12% on top (not used by default).
 * EXEMPT: no VAT (senior citizen and PWD fees). UNSET: not decided; kept whole and flagged.
 */
export type SalesVatClass = "INCLUSIVE" | "EXCLUSIVE" | "EXEMPT" | "UNSET";
export const SALES_VAT_CLASSES: { key: SalesVatClass; label: string }[] = [
  { key: "INCLUSIVE", label: "May VAT, kasama na sa presyo" },
  { key: "EXCLUSIVE", label: "May VAT, dagdag sa presyo (net of VAT)" },
  { key: "EXEMPT", label: "Walang VAT (exempt)" },
  { key: "UNSET", label: "Hindi pa alam" },
];

/** Fee groups for VAT: Billing's charge categories, plus online konsulta and senior/PWD fees split out. */
export const SALES_GROUPS = [
  { key: "ONLINE_KONSULTA", label: "Online konsulta (chat at video)" },
  { key: "CONSULTATION", label: "Face to face consultation" },
  { key: "SENIOR_PWD", label: "Senior citizen at PWD (kahit anong serbisyo)" },
  ...CHARGE_CATEGORIES.filter((c) => c.key !== "CONSULTATION").map((c) => ({ key: c.key as string, label: c.label as string })),
];
export const salesGroupLabel = (k: string) => SALES_GROUPS.find((g) => g.key === k)?.label ?? k;

// Owner, Jan 1 2027: online konsulta ₱1,000 and ₱500 are VAT inclusive. A regular face to face patient pays ₱1,000
// ("kapag non senior 1k ang binabayaran"), so VAT is inside that ₱1,000 too. Senior and PWD pay ₱800 and are
// VAT-exempt by law (RA 9994, RA 10754).
export const VAT_CLASS_DEFAULTS: Record<string, SalesVatClass> = { ONLINE_KONSULTA: "INCLUSIVE", CONSULTATION: "INCLUSIVE", SENIOR_PWD: "EXEMPT" };
export const VAT_SETTING_KEY = "accountingSalesVat";

/** Which VAT group a charge falls in. Senior/PWD is read from the charge description ("Senior" or "PWD"). */
export function salesGroupOf(c: { category: string; description: string }): string {
  if (/\b(senior|pwd)\b/i.test(c.description)) return "SENIOR_PWD";
  if (c.category === "CONSULTATION" && /^online konsulta/i.test(c.description)) return "ONLINE_KONSULTA";
  return c.category;
}

export const VAT_RATE = 12;

// ── Pure helpers (tested) ──

/** "1,234.50" or "1234.5" → 123450 centavos. Null when it isn't a valid peso amount. */
export function parsePesos(input: string | null | undefined): number | null {
  if (input == null) return null;
  const s = input.replace(/[₱,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/** 123450 → "₱1,234.50" */
export function formatCentavos(c: number): string {
  return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(c / 100);
}

/** 123450 → 1234.5, a plain number for CSV cells the accountant adds up (negatives stay numbers). */
export const centavosPlain = (c: number) => Math.round(c) / 100;

/** VAT inside a VAT-inclusive amount: gross × 12/112, rounded to the centavo. */
export function vatInGross(grossCentavos: number): number {
  return Math.round((grossCentavos * VAT_RATE) / (100 + VAT_RATE));
}

/** Expanded withholding on a supplier payment. The base excludes VAT. */
export function ewtOn(grossCentavos: number, inputVatCentavos: number, ratePct: number): number {
  return Math.round(((grossCentavos - inputVatCentavos) * ratePct) / 100);
}

type ExpenseLike = { grossCentavos: number; inputVatCentavos: number; ewtCentavos: number; vatClass: string };

/** Cost that goes to profit and loss: gross less input VAT, which the clinic claims against output VAT. */
export const expenseCost = (e: ExpenseLike) => e.grossCentavos - (e.vatClass === "VATABLE" ? e.inputVatCentavos : 0);
/** What actually left the clinic's cash: gross less the tax it withheld (and remits to BIR itself). */
export const expensePaidOut = (e: ExpenseLike) => e.grossCentavos - e.ewtCentavos;

/** Checks for an expense entry. Returns an error message in Taglish, or null. */
export function checkExpense(e: ExpenseLike & { ewtRate?: number | null }): string | null {
  if (e.grossCentavos <= 0) return "Dapat higit sa ₱0 ang halaga.";
  if (e.inputVatCentavos < 0 || e.ewtCentavos < 0) return "Hindi puwedeng negative ang VAT o withholding.";
  if (e.vatClass !== "VATABLE" && e.inputVatCentavos > 0) return "May input VAT lang kapag VAT invoice ang resibo.";
  if (e.inputVatCentavos > vatInGross(e.grossCentavos) + 1) return "Mas malaki ang input VAT kaysa 12/112 ng halaga. Pakitingnan ulit.";
  if (e.ewtCentavos >= e.grossCentavos) return "Mas malaki ang withholding kaysa halaga.";
  return null;
}

const asClass = (v: unknown): SalesVatClass =>
  v === "INCLUSIVE" || v === "EXCLUSIVE" || v === "EXEMPT" ? v : v === "VATABLE" ? "INCLUSIVE" : "UNSET";

export function readSalesVat(json: string | null | undefined): Record<string, SalesVatClass> {
  const out: Record<string, SalesVatClass> = {};
  let saved: Record<string, string> = {};
  try {
    saved = json ? JSON.parse(json) : {};
  } catch {
    saved = {};
  }
  for (const g of SALES_GROUPS) out[g.key] = asClass(saved[g.key] ?? VAT_CLASS_DEFAULTS[g.key]);
  // Categories added by other sections later (e.g. PRODUCT from Inventory) that were saved before they were listed here.
  for (const [k, v] of Object.entries(saved)) if (!(k in out)) out[k] = asClass(v);
  return out;
}

export type SalesLine = { group: string; billedPhp: number };

/**
 * Sales with VAT split out. Amounts in: whole pesos as billed. Amounts out: centavos.
 * billed = what Billing shows; vat = output VAT; net = sales before VAT (what goes to profit and loss).
 * UNSET groups are kept whole (no VAT taken out) and listed so nobody mistakes the figure for final.
 */
export function splitSalesVat(lines: SalesLine[], classes: Record<string, SalesVatClass>) {
  const rows = lines.map((l) => {
    const billed = l.billedPhp * 100;
    const cls = classes[l.group] ?? "UNSET";
    const vat = cls === "INCLUSIVE" ? vatInGross(billed) : cls === "EXCLUSIVE" ? Math.round((billed * VAT_RATE) / 100) : 0;
    const net = cls === "INCLUSIVE" ? billed - vat : billed;
    return { group: l.group, vatClass: cls, billed, vat, net };
  });
  const sum = (f: (r: (typeof rows)[number]) => number, pick?: (c: SalesVatClass) => boolean) =>
    rows.filter((r) => !pick || pick(r.vatClass)).reduce((s, r) => s + f(r), 0);
  return {
    rows,
    billed: sum((r) => r.billed),
    outputVat: sum((r) => r.vat),
    net: sum((r) => r.net),
    vatableSales: sum((r) => r.net, (c) => c === "INCLUSIVE" || c === "EXCLUSIVE"),
    exemptSales: sum((r) => r.net, (c) => c === "EXEMPT"),
    unsetSales: sum((r) => r.net, (c) => c === "UNSET"),
    unsetGroups: rows.filter((r) => r.vatClass === "UNSET" && r.billed > 0).map((r) => r.group),
  };
}

/** Calendar quarter of a date: "2027-Q1". */
export function quarterOf(date: string): string {
  return `${date.slice(0, 4)}-Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}`;
}

/** First and last day of "YYYY-Qn". */
export function quarterRange(q: string) {
  const year = q.slice(0, 4);
  const n = Number(q.slice(6));
  const startMonth = `${year}-${String((n - 1) * 3 + 1).padStart(2, "0")}`;
  const endMonth = `${year}-${String(n * 3).padStart(2, "0")}`;
  return { start: monthRange(startMonth).start, end: monthRange(endMonth).end };
}

export type Period = { kind: "month" | "quarter" | "year"; key: string; start: string; end: string; label: string };

const monthName = (m: string) => new Intl.DateTimeFormat("en-PH", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));

export function periodFor(kind: string | undefined, key: string | undefined, today: string): Period {
  if (kind === "year") {
    const y = key && /^\d{4}$/.test(key) ? key : today.slice(0, 4);
    return { kind: "year", key: y, start: `${y}-01-01`, end: `${y}-12-31`, label: `Year ${y}` };
  }
  if (kind === "quarter") {
    const q = key && /^\d{4}-Q[1-4]$/.test(key) ? key : quarterOf(today);
    return { kind: "quarter", key: q, ...quarterRange(q), label: q.replace("-", " ") };
  }
  const m = key && /^\d{4}-\d{2}$/.test(key) ? key : today.slice(0, 7);
  return { kind: "month", key: m, ...monthRange(m), label: monthName(m) };
}

export function shiftPeriod(p: Period, step: -1 | 1): string {
  if (p.kind === "year") return String(Number(p.key) + step);
  if (p.kind === "quarter") {
    let y = Number(p.key.slice(0, 4));
    let n = Number(p.key.slice(6)) + step;
    if (n < 1) { n = 4; y--; }
    if (n > 4) { n = 1; y++; }
    return `${y}-Q${n}`;
  }
  const d = new Date(`${p.key}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + step);
  return d.toISOString().slice(0, 7);
}

// ── Database ──

export async function salesVatClasses() {
  const row = await db.setting.findUnique({ where: { key: VAT_SETTING_KEY } });
  return readSalesVat(row?.value);
}

/** Expenses in a period, voided ones included (shown struck through, never counted). */
export function expensesIn(start: string, end: string) {
  return db.expense.findMany({ where: { date: { gte: start, lte: end } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }] });
}

/**
 * Profit and loss for a period.
 * Sales side follows the billing (charges), like a sales invoice, plus confirmed online konsulta GCash payments that
 * have no patient record (those never become charges). Cash side follows money actually received and paid.
 */
export async function profitAndLoss(start: string, end: string) {
  const from = manilaToUtc(start, "00:00");
  const to = manilaToUtc(addDays(end, 1), "00:00");
  const [charges, payments, konsulta, expenses, classes, purchases] = await Promise.all([
    db.charge.findMany({ where: { voidedAt: null, date: { gte: start, lte: end } }, select: { category: true, description: true, amountPhp: true } }),
    db.payment.findMany({ where: { voidedAt: null, date: { gte: start, lte: end } }, select: { amountPhp: true, method: true } }),
    db.consultPayment.findMany({ where: { status: "CONFIRMED", billingPaymentId: null, reviewedAt: { gte: from, lt: to } }, select: { amountPhp: true } }),
    db.expense.findMany({ where: { voidedAt: null, date: { gte: start, lte: end } } }),
    salesVatClasses(),
    inventoryPurchases(start, end),
  ]);

  const byGroup = sumBy(charges, salesGroupOf, (c) => c.amountPhp);
  const konsultaPhp = konsulta.reduce((s, k) => s + k.amountPhp, 0);
  // Online konsulta paid by someone with no patient record never becomes a charge, but it is a sale all the same.
  if (konsultaPhp) byGroup.ONLINE_KONSULTA = (byGroup.ONLINE_KONSULTA ?? 0) + konsultaPhp;
  const sales = splitSalesVat(Object.entries(byGroup).map(([group, billedPhp]) => ({ group, billedPhp })), classes);

  const expenseByCategory = sumBy(expenses, (e) => e.category, expenseCost);
  const operatingExpenses = expenses.reduce((s, e) => s + expenseCost(e), 0);
  const inputVat = expenses.reduce((s, e) => s + (e.vatClass === "VATABLE" ? e.inputVatCentavos : 0), 0);
  const ewtWithheld = expenses.reduce((s, e) => s + e.ewtCentavos, 0);
  const purchasesCost = purchases.total * 100;

  const collectedCentavos = payments.reduce((s, p) => s + p.amountPhp, 0) * 100 + konsultaPhp * 100;
  const paidOut = expenses.reduce((s, e) => s + expensePaidOut(e), 0) + purchasesCost;

  return {
    start, end,
    sales,
    konsultaWithoutRecord: konsultaPhp * 100,
    purchases: { connected: purchases.connected, total: purchasesCost, byKind: Object.fromEntries(Object.entries(purchases.byKind).map(([k, v]) => [k, v * 100])) },
    expenseByCategory,
    operatingExpenses,
    netIncome: sales.net - purchasesCost - operatingExpenses,
    vat: { output: sales.outputVat, input: inputVat, payable: sales.outputVat - inputVat },
    ewtWithheld,
    cash: {
      collected: collectedCentavos,
      collectedByMethod: Object.fromEntries(Object.entries(sumBy(payments, (p) => p.method, (p) => p.amountPhp)).map(([k, v]) => [k, v * 100])),
      paidOut,
      net: collectedCentavos - paidOut,
    },
    expenseCount: expenses.length,
  };
}

/** Month-by-month figures for a year view. */
export async function monthlyTrend(year: string) {
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  return Promise.all(
    months.map(async (m) => {
      const { start, end } = monthRange(m);
      const pl = await profitAndLoss(start, end);
      return { month: m, netSales: pl.sales.net, purchases: pl.purchases.total, expenses: pl.operatingExpenses, netIncome: pl.netIncome, collected: pl.cash.collected };
    }),
  );
}

/** Withholding per payee for a quarter: what goes on each BIR 2307 and the quarterly alphalist (QAP). */
export async function withholdingByPayee(start: string, end: string) {
  const rows = await db.expense.findMany({ where: { voidedAt: null, ewtCentavos: { gt: 0 }, date: { gte: start, lte: end } }, orderBy: { date: "asc" } });
  const map = new Map<string, { payee: string; payeeTin: string | null; rate: number | null; base: number; ewt: number; count: number }>();
  for (const e of rows) {
    const key = `${(e.payeeTin ?? "").replace(/\D/g, "") || e.payee.toLowerCase()}|${e.ewtRate ?? ""}`;
    const r = map.get(key) ?? { payee: e.payee, payeeTin: e.payeeTin, rate: e.ewtRate, base: 0, ewt: 0, count: 0 };
    r.base += e.grossCentavos - (e.vatClass === "VATABLE" ? e.inputVatCentavos : 0);
    r.ewt += e.ewtCentavos;
    r.count++;
    map.set(key, r);
  }
  return [...map.values()].sort((a, b) => b.ewt - a.ewt);
}
