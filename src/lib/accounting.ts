import { db } from "./db";
import { addDays, manilaToUtc } from "./time";
import { CHARGE_CATEGORIES, monthRange, sumBy } from "./billing";
import { inventoryPurchases } from "./accounting-inventory";
import { inventoryForPeriod } from "./accounting-cogs";

// Clinica Medica 101 Inc. is a VAT-registered domestic corporation (BIR COR, RDO 049).
// The books follow the clinic's audited financial statements (PFRS for Small Entities, Dec 31 year end):
// - accrual basis, historical cost, revenue shown net of VAT and discounts
// - income statement by function: revenue, cost of sales and service, gross profit, administrative expenses,
//   profit before tax, income tax (the higher of regular corporate income tax and MCIT)
// - inventories at FIFO cost; cost of sales = beginning inventory + purchases - ending inventory
// - property and equipment at cost, straight-line depreciation (computer and office equipment: 5 years)
// - input VAT is an asset (other current assets), not an expense
// - advances from stockholders are a liability, not income
// These reports are working numbers for the clinic and its accountant, not the audited statements or BIR returns.

/** Where an expense goes in the income statement. CAPITAL = property and equipment (depreciated); NONE = not an expense. */
export type ExpenseFunction = "COST_OF_SERVICE" | "ADMIN" | "CAPITAL" | "NONE";

export const EXPENSE_CATEGORIES = [
  // Cost of service
  // Owner, Jan 1 2027: doctor and nurse are paid a fixed daily rate, not per service. Which line they go on is a setting
  // (STAFF_LINE_SETTING_KEY) until the accountant decides.
  { key: "DOCTOR_NURSE_DAILY", label: "Doctor at nurse (fixed daily rate)", fn: "COST_OF_SERVICE", ewt: 10 },
  { key: "MEDICAL_SUPPLIES", label: "Medical supplies at lab na hindi stock (cost of service)", fn: "COST_OF_SERVICE", ewt: null },
  { key: "OTHER_COST_OF_SERVICE", label: "Iba pang cost of service", fn: "COST_OF_SERVICE", ewt: null },
  // Administrative expenses (same lines as the audited statements, Note 14)
  { key: "SALARIES", label: "Salaries and wages", fn: "ADMIN", ewt: null },
  { key: "GOVT_CONTRIBUTIONS", label: "SSS, PhilHealth at HDMF (Pag-IBIG) contribution", fn: "ADMIN", ewt: null },
  { key: "ASSOCIATION_DUES", label: "Association dues", fn: "ADMIN", ewt: null },
  { key: "UTILITIES", label: "Light and water (kuryente at tubig)", fn: "ADMIN", ewt: null },
  { key: "TAXES_LICENSES", label: "Taxes and licenses (mayor's permit, real property tax)", fn: "ADMIN", ewt: null },
  { key: "PROFESSIONAL_FEES", label: "Professional fee (accountant, auditor, lawyer)", fn: "ADMIN", ewt: 10 },
  { key: "COMMUNICATION", label: "Telephone at internet", fn: "ADMIN", ewt: null },
  { key: "PARKING", label: "Parking dues", fn: "ADMIN", ewt: null },
  { key: "INSURANCE", label: "Insurance", fn: "ADMIN", ewt: null },
  { key: "MARKETING", label: "Marketing at ads (Facebook ads, printing)", fn: "ADMIN", ewt: null },
  { key: "OFFICE_SUPPLIES", label: "Office supplies", fn: "ADMIN", ewt: null },
  { key: "REPAIRS", label: "Repairs at maintenance", fn: "ADMIN", ewt: 2 },
  { key: "RENT", label: "Renta (rent)", fn: "ADMIN", ewt: 5 },
  { key: "TRANSPORT", label: "Transportation at delivery", fn: "ADMIN", ewt: null },
  { key: "BANK_FEES", label: "Bank at GCash fees", fn: "ADMIN", ewt: null },
  { key: "SOFTWARE", label: "Software at subscriptions", fn: "ADMIN", ewt: null },
  { key: "OTHER", label: "Iba pang administrative expense", fn: "ADMIN", ewt: null },
  // Property and equipment: not an expense when bought; depreciated monthly
  { key: "EQUIPMENT", label: "Computer at office equipment (5 taon na depreciation)", fn: "CAPITAL", ewt: null },
  { key: "FURNITURE", label: "Furniture at fixtures (5 taon na depreciation)", fn: "CAPITAL", ewt: null },
  // Cash out that is not an expense
  { key: "BIR_REMITTANCE", label: "Bayad sa BIR (VAT, withholding, income tax): hindi gastos", fn: "NONE", ewt: null },
] as const satisfies readonly { key: string; label: string; fn: ExpenseFunction; ewt: number | null }[];
export const EXPENSE_CATEGORY_KEYS = EXPENSE_CATEGORIES.map((c) => c.key) as [string, ...string[]];
export const expenseCategoryLabel = (k: string) => (k === "DEPRECIATION" ? "Depreciation" : EXPENSE_CATEGORIES.find((c) => c.key === k)?.label ?? k);
export const expenseFunction = (k: string, staffLine?: ExpenseFunction): ExpenseFunction =>
  k === "DOCTOR_NURSE_DAILY" && staffLine ? staffLine : EXPENSE_CATEGORIES.find((c) => c.key === k)?.fn ?? "ADMIN";

export const STAFF_LINE_SETTING_KEY = "accountingStaffLine";
export const readStaffLine = (v: string | null | undefined): ExpenseFunction => (v === "ADMIN" ? "ADMIN" : "COST_OF_SERVICE");
export async function staffLine(): Promise<ExpenseFunction> {
  return readStaffLine((await db.setting.findUnique({ where: { key: STAFF_LINE_SETTING_KEY } }))?.value);
}

/** Computer and office equipment (audited statements, Note 2.7). Furniture uses the same until the accountant says otherwise. */
export const USEFUL_LIFE_MONTHS = 60;

export const EXPENSE_METHODS = [
  { key: "CASH", label: "Cash" },
  { key: "GCASH", label: "GCash" },
  { key: "MAYA", label: "Maya" },
  { key: "BANK", label: "Bank transfer" },
  { key: "CHEQUE", label: "Cheque" },
  { key: "CARD", label: "Card" },
  // The clinic's books carry these as "Advances from stockholders" (a liability), so no clinic cash went out.
  { key: "STOCKHOLDER", label: "Binayaran ng stockholder (advance)" },
] as const;
export const EXPENSE_METHOD_KEYS = EXPENSE_METHODS.map((m) => m.key) as [string, ...string[]];
export const expenseMethodLabel = (k: string) => EXPENSE_METHODS.find((m) => m.key === k)?.label ?? k;

/** Regular corporate income tax for a small corporation (net taxable income ≤ ₱5M, assets ≤ ₱100M): 20%. MCIT: 2% of gross income. */
export const RCIT_RATE = 20;
export const MCIT_RATE = 2;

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
// VAT-exempt by law (RA 9994, RA 10754). The 2025 audited statements (Note 20) declare output VAT of 12% on all
// revenue, so the other fee groups default to VAT inclusive as well.
export const VAT_CLASS_DEFAULTS: Record<string, SalesVatClass> = {
  ONLINE_KONSULTA: "INCLUSIVE", CONSULTATION: "INCLUSIVE", SENIOR_PWD: "EXEMPT",
  SESSION: "INCLUSIVE", PACKAGE: "INCLUSIVE", PRODUCT: "INCLUSIVE", OTHER: "INCLUSIVE",
};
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
/** What actually left the clinic's cash: gross less the tax it withheld (and remits to BIR itself). Zero when a stockholder paid. */
export const expensePaidOut = (e: ExpenseLike & { method?: string }) => (e.method === "STOCKHOLDER" ? 0 : e.grossCentavos - e.ewtCentavos);

const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;

/**
 * Straight-line depreciation of one asset within [start, end], by whole months, from the month it was bought
 * (available for use), no residual value. Cents are spread so the full cost is reached in the last month.
 */
export function depreciationIn(cost: number, acquired: string, start: string, end: string, lifeMonths = USEFUL_LIFE_MONTHS): number {
  const first = monthIndex(acquired);
  const upTo = (m: number) => {
    const n = Math.max(0, Math.min(lifeMonths, m - first + 1));
    return Math.round((cost * n) / lifeMonths);
  };
  return upTo(monthIndex(end)) - upTo(monthIndex(start) - 1);
}

/** Cost still on the books at the end of a date (cost less depreciation to date). */
export function carryingAmount(cost: number, acquired: string, asOf: string, lifeMonths = USEFUL_LIFE_MONTHS): number {
  if (asOf < acquired) return 0;
  return cost - depreciationIn(cost, acquired, acquired, asOf, lifeMonths);
}

/** Income tax estimate: 20% of profit before tax, or 2% MCIT of gross income, whichever is higher. */
export function incomeTaxEstimate(profitBeforeTax: number, grossProfit: number) {
  const rcit = Math.max(0, Math.round((profitBeforeTax * RCIT_RATE) / 100));
  const mcit = Math.max(0, Math.round((grossProfit * MCIT_RATE) / 100));
  return { rcit, mcit, tax: Math.max(rcit, mcit), basis: mcit > rcit ? ("MCIT" as const) : ("RCIT" as const) };
}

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
 * Income statement for a period, laid out like the audited statements (by function).
 * Revenue follows the billing (charges), like a sales invoice, plus confirmed online konsulta GCash payments that have no
 * patient record (those never become charges). Cash side follows money actually received and paid.
 */
export async function profitAndLoss(start: string, end: string) {
  const from = manilaToUtc(start, "00:00");
  const to = manilaToUtc(addDays(end, 1), "00:00");
  const [charges, payments, konsulta, expenses, assets, classes, purchases, stock, staff] = await Promise.all([
    db.charge.findMany({ where: { voidedAt: null, date: { gte: start, lte: end } }, select: { category: true, description: true, amountPhp: true } }),
    db.payment.findMany({ where: { voidedAt: null, date: { gte: start, lte: end } }, select: { amountPhp: true, method: true } }),
    db.consultPayment.findMany({ where: { status: "CONFIRMED", billingPaymentId: null, reviewedAt: { gte: from, lt: to } }, select: { amountPhp: true } }),
    db.expense.findMany({ where: { voidedAt: null, date: { gte: start, lte: end } } }),
    // Property and equipment bought up to the end of the period, for depreciation.
    db.expense.findMany({ where: { voidedAt: null, date: { lte: end }, category: { in: CAPITAL_KEYS } } }),
    salesVatClasses(),
    inventoryPurchases(start, end),
    inventoryForPeriod(start, end),
    staffLine(),
  ]);

  const byGroup = sumBy(charges, salesGroupOf, (c) => c.amountPhp);
  const konsultaPhp = konsulta.reduce((s, k) => s + k.amountPhp, 0);
  // Online konsulta paid by someone with no patient record never becomes a charge, but it is a sale all the same.
  if (konsultaPhp) byGroup.ONLINE_KONSULTA = (byGroup.ONLINE_KONSULTA ?? 0) + konsultaPhp;
  const sales = splitSalesVat(Object.entries(byGroup).map(([group, billedPhp]) => ({ group, billedPhp })), classes);

  // Inventory at FIFO. Beginning + purchases - ending = what was taken out: goods sold (cost of sales), supplies and
  // medicines used in services (cost of service, Owner Jan 1 2027: "may mga direct cost ang services"), and losses.
  const purchasesCost = purchases.total * 100;
  const costOfSales = stock.sold + stock.losses;

  const of = (fn: ExpenseFunction) => expenses.filter((e) => expenseFunction(e.category, staff) === fn);
  const costOfServiceByCategory = sumBy(of("COST_OF_SERVICE"), (e) => e.category, expenseCost);
  const costOfService = stock.used + of("COST_OF_SERVICE").reduce((s, e) => s + expenseCost(e), 0);
  const adminByCategory = sumBy(of("ADMIN"), (e) => e.category, expenseCost);
  const depreciation = assets.reduce((s, e) => s + depreciationIn(expenseCost(e), e.date, start, end), 0);
  if (depreciation) adminByCategory.DEPRECIATION = depreciation;
  const adminExpenses = of("ADMIN").reduce((s, e) => s + expenseCost(e), 0) + depreciation;

  const grossProfit = sales.net - costOfSales - costOfService;
  const profitBeforeTax = grossProfit - adminExpenses;
  const incomeTax = incomeTaxEstimate(profitBeforeTax, grossProfit);

  const inputVat = expenses.reduce((s, e) => s + (e.vatClass === "VATABLE" ? e.inputVatCentavos : 0), 0);
  const ewtWithheld = expenses.reduce((s, e) => s + e.ewtCentavos, 0);
  const capitalBought = of("CAPITAL").reduce((s, e) => s + expenseCost(e), 0);

  const collectedCentavos = payments.reduce((s, p) => s + p.amountPhp, 0) * 100 + konsultaPhp * 100;
  const paidOut = expenses.reduce((s, e) => s + expensePaidOut(e), 0) + purchasesCost;
  const paidByStockholders = expenses.filter((e) => e.method === "STOCKHOLDER").reduce((s, e) => s + e.grossCentavos - e.ewtCentavos, 0);

  return {
    start, end,
    sales,
    konsultaWithoutRecord: konsultaPhp * 100,
    inventory: {
      connected: purchases.connected, begin: stock.begin, purchases: purchasesCost, end: stock.end, sold: stock.sold, used: stock.used, losses: stock.losses,
      purchasesByKind: Object.fromEntries(Object.entries(purchases.byKind).map(([k, v]) => [k, v * 100])),
    },
    costOfSales,
    costOfServiceByCategory,
    costOfService,
    grossProfit,
    adminByCategory,
    adminExpenses,
    depreciation,
    profitBeforeTax,
    incomeTax,
    netIncome: profitBeforeTax - incomeTax.tax,
    capitalBought,
    vat: { output: sales.outputVat, input: inputVat, payable: sales.outputVat - inputVat },
    ewtWithheld,
    cash: {
      collected: collectedCentavos,
      collectedByMethod: Object.fromEntries(Object.entries(sumBy(payments, (p) => p.method, (p) => p.amountPhp)).map(([k, v]) => [k, v * 100])),
      paidOut,
      paidByStockholders,
      net: collectedCentavos - paidOut,
    },
    expenseCount: expenses.length,
  };
}

const CAPITAL_KEYS = EXPENSE_CATEGORIES.filter((c) => c.fn === "CAPITAL").map((c) => c.key as string);

/** Month-by-month figures for a year view. */
export async function monthlyTrend(year: string) {
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  return Promise.all(
    months.map(async (m) => {
      const { start, end } = monthRange(m);
      const pl = await profitAndLoss(start, end);
      return {
        month: m, revenue: pl.sales.net, costOfSalesAndService: pl.costOfSales + pl.costOfService, grossProfit: pl.grossProfit,
        admin: pl.adminExpenses, profitBeforeTax: pl.profitBeforeTax, collected: pl.cash.collected,
      };
    }),
  );
}

/** Property and equipment bought through Accounting, with depreciation to date. */
export async function propertyAndEquipment(asOf: string) {
  const rows = await db.expense.findMany({ where: { voidedAt: null, date: { lte: asOf }, category: { in: CAPITAL_KEYS } }, orderBy: { date: "asc" } });
  return rows.map((e) => {
    const cost = expenseCost(e);
    const carrying = carryingAmount(cost, e.date, asOf);
    return { id: e.id, date: e.date, category: e.category, description: e.description, cost, accumulated: cost - carrying, carrying };
  });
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
