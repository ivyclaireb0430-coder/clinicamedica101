import Link from "next/link";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import { audit } from "@/lib/audit";
import { todayManila } from "@/lib/time";
import { PAYMENT_METHODS } from "@/lib/billing";
import { EmptyState, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/PrintButton";
import {
  EXPENSE_CATEGORIES, EXPENSE_METHODS, SALES_GROUPS, SALES_VAT_CLASSES, VAT_CLASSES,
  MCIT_RATE, RCIT_RATE, expenseCategoryLabel, expenseCost, expenseFunction, expenseMethodLabel, expensesIn, formatCentavos, monthlyTrend, periodFor, profitAndLoss, propertyAndEquipment,
  quarterOf, quarterRange, salesGroupLabel, salesVatClasses, shiftPeriod, staffLine, vatClassLabel, withholdingByPayee, type Period,
} from "@/lib/accounting";
import { addExpense, deleteService, removeSupply, saveSalesVat, saveService, setSupply, saveStaffLine, voidExpense } from "./actions";
import { serviceProfit, servicesWithCost } from "@/lib/service-costs";
import { db } from "@/lib/db";

type SP = { tab?: string; period?: string; key?: string; month?: string; q?: string; saved?: string; error?: string; open?: string };

const TABS = [
  { key: "summary", label: "Profit and loss" },
  { key: "expenses", label: "Expenses" },
  { key: "services", label: "Per service" },
  { key: "tax", label: "VAT and withholding" },
  { key: "year", label: "Full year" },
];

export default async function AccountingPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requirePermission("accounting:read");
  const sp = await searchParams;
  const tab = TABS.find((t) => t.key === sp.tab)?.key ?? "summary";
  await audit({ userId: user.id, action: "VIEW", entity: "Report", detail: `accounting:${tab}` });
  const today = todayManila();

  return (
    <>
      <PageHeader title="Accounting" subtitle="Revenue, expenses, VAT and withholding of Clinica Medica 101 Inc." />
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200 print:hidden">
        {TABS.map((t) => (
          <Link key={t.key} href={`/accounting?tab=${t.key}`} className={`shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${tab === t.key ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500"}`}>
            {t.label}
          </Link>
        ))}
      </div>
      {sp.error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{sp.error}</p>}
      {sp.saved && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{sp.saved === "void" ? "Expense voided." : "Saved."}</p>}
      {tab === "summary" && <Summary period={periodFor(sp.period, sp.key, today)} />}
      {tab === "expenses" && (
        <Expenses month={sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : today.slice(0, 7)} today={today}
          canWrite={can(user.role, "accounting:write")} canVoid={can(user.role, "accounting:manage")} />
      )}
      {tab === "services" && <Services period={periodFor(sp.period, sp.key, today)} open={sp.open} canManage={can(user.role, "accounting:manage")} />}
      {tab === "tax" && <Tax quarter={sp.q && /^\d{4}-Q[1-4]$/.test(sp.q) ? sp.q : quarterOf(today)} canManage={can(user.role, "accounting:manage")} />}
      {tab === "year" && <Year year={sp.key && /^\d{4}$/.test(sp.key) ? sp.key : today.slice(0, 4)} />}
    </>
  );
}

function Row({ label, value, strong, minus, indent, muted }: { label: React.ReactNode; value: number; strong?: boolean; minus?: boolean; indent?: boolean; muted?: boolean }) {
  return (
    <tr className={`border-t border-slate-100 ${strong ? "font-semibold" : ""} ${muted ? "text-slate-400" : ""}`}>
      <td className={`py-1 pr-2 ${indent ? "pl-4" : ""}`}>{label}</td>
      <td className={`text-right tabular-nums ${value < 0 ? "text-red-700" : ""}`}>{minus && value ? `(${formatCentavos(value)})` : formatCentavos(value)}</td>
    </tr>
  );
}

function PeriodPicker({ p, tab = "summary", csv = true }: { p: Period; tab?: string; csv?: boolean }) {
  const href = (kind: string, key: string) => `/accounting?tab=${tab}&period=${kind}&key=${key}`;
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <div className="flex overflow-hidden rounded-lg border border-slate-200 text-sm">
        {(["month", "quarter", "year"] as const).map((k) => (
          <Link key={k} href={href(k, "")} className={`px-3 py-1.5 ${p.kind === k ? "bg-brand-600 text-white" : "bg-white text-slate-600"}`}>
            {k === "month" ? "Month" : k === "quarter" ? "Quarter" : "Year"}
          </Link>
        ))}
      </div>
      <Link href={href(p.kind, shiftPeriod(p, -1))} className="btn-secondary" aria-label="Previous">←</Link>
      <span className="font-medium">{p.label}</span>
      <Link href={href(p.kind, shiftPeriod(p, 1))} className="btn-secondary" aria-label="Next">→</Link>
      <PrintButton label="Print / PDF" className="btn-secondary" />
      {csv && <a className="btn-secondary" href={`/api/export/accounting-pl?from=${p.start}&to=${p.end}`}>CSV</a>}
    </div>
  );
}

async function Summary({ period }: { period: Period }) {
  const [pl, ppe] = await Promise.all([profitAndLoss(period.start, period.end), propertyAndEquipment(period.end)]);
  const unset = pl.sales.unsetGroups;
  const H = ({ children }: { children: React.ReactNode }) => <tr><td colSpan={2} className="pt-3 text-xs font-semibold uppercase text-slate-500">{children}</td></tr>;
  return (
    <div className="space-y-4">
      <PeriodPicker p={period} />
      <p className="muted hidden print:block">Clinica Medica 101 Inc. · Statement of income · {period.label} ({period.start} to {period.end})</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Revenue (net of VAT)" value={pl.sales.net} />
        <Tile label="Gross profit" value={pl.grossProfit} tone={pl.grossProfit < 0 ? "red" : undefined} />
        <Tile label="Profit (loss) before income tax" value={pl.profitBeforeTax} tone={pl.profitBeforeTax < 0 ? "red" : "green"} />
        <Tile label="Cash received" value={pl.cash.collected} />
      </div>
      {unset.length > 0 && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          VAT is not set yet for: {unset.map(salesGroupLabel).join(", ")}. Their full amounts are used here for now.{" "}
          <Link className="underline" href="/accounting?tab=tax">Set it in VAT and withholding</Link>.
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="card text-sm">
          <h2 className="mb-2">Statement of income</h2>
          <table className="w-full">
            <tbody>
              <H>Revenue (sales and service income)</H>
              {pl.sales.rows.map((r) => (
                <Row key={r.group} indent label={<>{salesGroupLabel(r.group)} <span className="muted text-xs">billed {formatCentavos(r.billed)}</span></>} value={r.net} />
              ))}
              {pl.sales.rows.length === 0 && <Row indent muted label="No sales" value={0} />}
              <Row strong label="Revenue" value={pl.sales.net} />
              <H>Cost of sales and service</H>
              <Row indent label="Medicines and products sold (FIFO)" value={pl.inventory.sold} />
              {pl.inventory.losses !== 0 && <Row indent label="Expired, damaged and count shortages" value={pl.inventory.losses} />}
              <Row indent label="Cost of sales" value={pl.costOfSales} />
              <Row indent label="Supplies and medicines used in services (FIFO)" value={pl.inventory.used} />
              {EXPENSE_CATEGORIES.filter((c) => pl.costOfServiceByCategory[c.key]).map((c) => (
                <Row key={c.key} indent label={c.label.replace(" (cost of service)", "")} value={pl.costOfServiceByCategory[c.key]} />
              ))}
              <Row indent label="Cost of service" value={pl.costOfService} />
              <Row strong minus label="Total cost of sales and service" value={pl.costOfSales + pl.costOfService} />
              <tr><td colSpan={2} className="muted pb-1 pl-4 text-xs">
                Inventory: beginning {formatCentavos(pl.inventory.begin)} + purchases {formatCentavos(pl.inventory.purchases)} − ending {formatCentavos(pl.inventory.end)}
              </td></tr>
              <Row strong label="Gross profit" value={pl.grossProfit} />
              <H>Administrative expenses (net of input VAT)</H>
              {[...EXPENSE_CATEGORIES.map((c) => c.key as string), "DEPRECIATION"].filter((k) => pl.adminByCategory[k]).map((k) => (
                <Row key={k} indent label={expenseCategoryLabel(k)} value={pl.adminByCategory[k]} />
              ))}
              {pl.adminExpenses === 0 && <Row indent muted label="No expenses recorded" value={0} />}
              <Row strong minus label="Total administrative expenses" value={pl.adminExpenses} />
              <Row strong label="Profit (loss) before tax" value={pl.profitBeforeTax} />
              <Row minus label={<>Income tax (estimate, {pl.incomeTax.basis === "MCIT" ? `MCIT ${MCIT_RATE}% of gross profit` : `RCIT ${RCIT_RATE}%`})</>} value={pl.incomeTax.tax} />
              <Row strong label="Net income (loss)" value={pl.netIncome} />
            </tbody>
          </table>
          <p className="muted mt-2 text-xs">
            Follows the audited FS accounting policies: accrual, revenue net of VAT, FIFO inventory, equipment depreciated over 5 years,
            and income tax at the higher of RCIT {RCIT_RATE}% or MCIT {MCIT_RATE}%. These are working numbers for the clinic and accountant, not the audited FS or BIR return.
          </p>
        </section>
        <div className="space-y-4">
          <section className="card text-sm">
            <h2 className="mb-2">VAT and withholding</h2>
            <table className="w-full">
              <tbody>
                <Row label="Output VAT (on sales)" value={pl.vat.output} />
                <Row minus label="Input VAT (on expense VAT invoices)" value={pl.vat.input} />
                <Row strong label={pl.vat.payable >= 0 ? "VAT payable (estimate)" : "Excess input VAT (carry over)"} value={Math.abs(pl.vat.payable)} />
                <Row label="Withholding deducted from suppliers (to remit)" value={pl.ewtWithheld} />
              </tbody>
            </table>
            <p className="muted mt-2 text-xs">Input VAT on Inventory stock purchases is not included yet.</p>
          </section>
          <section className="card text-sm">
            <h2 className="mb-2">Cash</h2>
            <table className="w-full">
              <tbody>
                {PAYMENT_METHODS.map((m) => <Row key={m.key} indent label={`Received: ${m.label}`} value={pl.cash.collectedByMethod[m.key] ?? 0} />)}
                {pl.konsultaWithoutRecord > 0 && <Row indent label="Online consult GCash (no patient record)" value={pl.konsultaWithoutRecord} />}
                <Row strong label="Total received" value={pl.cash.collected} />
                <Row minus label="Paid for expenses, equipment and stock (net of withholding)" value={pl.cash.paidOut} />
                <Row strong label="Net cash" value={pl.cash.net} />
                {pl.cash.paidByStockholders > 0 && <Row muted label="Paid by stockholders (advances, not from the clinic)" value={pl.cash.paidByStockholders} />}
              </tbody>
            </table>
          </section>
          {ppe.length > 0 && (
            <section className="card text-sm">
              <h2 className="mb-2">Property and equipment <span className="muted font-normal">(as of {period.end})</span></h2>
              <table className="w-full">
                <thead className="text-left text-slate-500"><tr><th className="py-1">Item</th><th className="text-right">Cost</th><th className="text-right">Carrying</th></tr></thead>
                <tbody>
                  {ppe.map((a) => (
                    <tr key={a.id} className="border-t border-slate-100">
                      <td className="py-1 pr-2">{a.description}<div className="muted text-xs">{a.date}</div></td>
                      <td className="text-right tabular-nums">{formatCentavos(a.cost)}</td>
                      <td className="text-right tabular-nums">{formatCentavos(a.carrying)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function Tile({ label, value, tone }: { label: string; value: number; tone?: "red" | "green" }) {
  return (
    <div className="card">
      <div className="muted">{label}</div>
      <div className={`text-xl font-semibold tabular-nums ${tone === "red" ? "text-red-700" : tone === "green" ? "text-emerald-700" : ""}`}>{formatCentavos(value)}</div>
    </div>
  );
}

const monthLabel = (m: string) => new Intl.DateTimeFormat("en-PH", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));
const prevM = (m: string, step: number) => {
  const d = new Date(`${m}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + step);
  return d.toISOString().slice(0, 7);
};

async function Expenses({ month, today, canWrite, canVoid }: { month: string; today: string; canWrite: boolean; canVoid: boolean }) {
  const { start, end } = periodFor("month", month, today);
  const rows = await expensesIn(start, end);
  const live = rows.filter((r) => !r.voidedAt);
  const total = live.reduce((s, r) => s + r.grossCentavos, 0);
  const vat = live.reduce((s, r) => s + (r.vatClass === "VATABLE" ? r.inputVatCentavos : 0), 0);
  const ewt = live.reduce((s, r) => s + r.ewtCentavos, 0);
  const defaultDate = today.startsWith(month) ? today : end;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link href={`/accounting?tab=expenses&month=${prevM(month, -1)}`} className="btn-secondary" aria-label="Previous month">←</Link>
        <form className="flex gap-2"><input type="hidden" name="tab" value="expenses" /><input className="input" type="month" name="month" defaultValue={month} /><button className="btn-secondary">Go</button></form>
        <Link href={`/accounting?tab=expenses&month=${prevM(month, 1)}`} className="btn-secondary" aria-label="Next month">→</Link>
        <a className="btn-secondary" href={`/api/export/accounting-expenses?from=${start}&to=${end}`}>CSV for the accountant</a>
      </div>

      {canWrite && (
        <details className="card" open={live.length === 0}>
          <summary className="cursor-pointer font-medium">+ Record an expense</summary>
          <form action={addExpense} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div><label className="label" htmlFor="date">Date</label><input id="date" className="input" type="date" name="date" defaultValue={defaultDate} required /></div>
            <div>
              <label className="label" htmlFor="category">Category</label>
              <select id="category" className="input" name="category" required defaultValue="">
                <option value="" disabled>Choose…</option>
                {([["COST_OF_SERVICE", "Cost of service"], ["ADMIN", "Administrative expenses"], ["CAPITAL", "Property and equipment"], ["NONE", "Not an expense"]] as const).map(([fn, label]) => (
                  <optgroup key={fn} label={label}>
                    {EXPENSE_CATEGORIES.filter((c) => c.fn === fn).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                  </optgroup>
                ))}
              </select>
            </div>
            <div><label className="label" htmlFor="description">What for</label><input id="description" className="input" name="description" maxLength={160} placeholder="e.g. Rent for Unit 1101, January" required /></div>
            <div><label className="label" htmlFor="payee">Paid to (supplier or person)</label><input id="payee" className="input" name="payee" maxLength={120} required /></div>
            <div><label className="label" htmlFor="payeeTin">Payee TIN <span className="muted font-normal">(if there is a receipt)</span></label><input id="payeeTin" className="input" name="payeeTin" inputMode="numeric" placeholder="000-000-000-00000" /></div>
            <div><label className="label" htmlFor="invoiceNo">Invoice / OR no.</label><input id="invoiceNo" className="input" name="invoiceNo" maxLength={40} /></div>
            <div><label className="label" htmlFor="gross">Amount on receipt (₱, VAT included)</label><input id="gross" className="input" name="gross" inputMode="decimal" placeholder="0.00" required /></div>
            <div>
              <label className="label" htmlFor="vatClass">VAT on receipt</label>
              <select id="vatClass" className="input" name="vatClass" defaultValue="VATABLE">
                {VAT_CLASSES.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}
              </select>
            </div>
            <div><label className="label" htmlFor="inputVat">Input VAT (₱) <span className="muted font-normal">(on the VAT invoice)</span></label><input id="inputVat" className="input" name="inputVat" inputMode="decimal" placeholder="amount × 12/112" /></div>
            <div><label className="label" htmlFor="ewtRate">Withholding rate <span className="muted font-normal">(if withheld)</span></label>
              <select id="ewtRate" className="input" name="ewtRate" defaultValue="">
                <option value="">None</option>
                <option value="1">1% (goods)</option>
                <option value="2">2% (services)</option>
                <option value="5">5% (rent)</option>
                <option value="10">10% (professional fee)</option>
                <option value="15">15% (professional fee, high income)</option>
              </select>
            </div>
            <div><label className="label" htmlFor="ewt">Withholding deducted (₱)</label><input id="ewt" className="input" name="ewt" inputMode="decimal" placeholder="0.00" /></div>
            <div>
              <label className="label" htmlFor="method">How it was paid</label>
              <select id="method" className="input" name="method" defaultValue="CASH">
                {EXPENSE_METHODS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </select>
            </div>
            <div><label className="label" htmlFor="reference">Reference / cheque no.</label><input id="reference" className="input" name="reference" maxLength={60} /></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="notes">Notes</label><input id="notes" className="input" name="notes" maxLength={300} /></div>
            <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-3">
              <button className="btn">Save expense</button>
              <span className="muted text-xs">Input VAT is 12/112 of the amount on a VAT invoice. Withholding is computed on the amount without VAT.</span>
            </div>
          </form>
        </details>
      )}

      <section className="card grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div><div className="muted">Expenses in {monthLabel(month)}</div><div className="text-xl font-semibold">{formatCentavos(total)}</div></div>
        <div><div className="muted">Input VAT</div><div className="font-medium">{formatCentavos(vat)}</div></div>
        <div><div className="muted">Withholding to remit</div><div className="font-medium">{formatCentavos(ewt)}</div></div>
        <div><div className="muted">Count</div><div className="font-medium">{live.length}</div></div>
      </section>

      {rows.length === 0 ? <EmptyState>No expenses recorded this month yet.</EmptyState> : (
        <section className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500">
              <tr><th className="py-1">Date</th><th>Category</th><th>What for / paid to</th><th>VAT</th><th className="text-right">Amount</th><th className="text-right">Input VAT</th><th className="text-right">Withholding</th><th className="text-right">Cost</th>{canVoid && <th />}</tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className={`border-t border-slate-100 align-top ${e.voidedAt ? "text-slate-400 line-through" : ""}`}>
                  <td className="py-1 pr-2 whitespace-nowrap">{e.date}</td>
                  <td className="pr-2">{expenseCategoryLabel(e.category).split(" (")[0].split(":")[0]}{expenseFunction(e.category) === "CAPITAL" && <div className="muted text-xs">Equipment, depreciated</div>}</td>
                  <td className="pr-2">
                    {e.description}
                    <div className="muted text-xs">{[e.payee, e.payeeTin && `TIN ${e.payeeTin}`, e.invoiceNo && `Inv ${e.invoiceNo}`, expenseMethodLabel(e.method), e.reference].filter(Boolean).join(" · ")}</div>
                    {e.voidedAt && <div className="text-xs no-underline">Void: {e.voidReason}</div>}
                  </td>
                  <td className="pr-2 text-xs">{vatClassLabel(e.vatClass).split(" (")[0]}</td>
                  <td className="text-right tabular-nums">{formatCentavos(e.grossCentavos)}</td>
                  <td className="text-right tabular-nums">{e.inputVatCentavos ? formatCentavos(e.inputVatCentavos) : "—"}</td>
                  <td className="text-right tabular-nums">{e.ewtCentavos ? `${formatCentavos(e.ewtCentavos)}${e.ewtRate ? ` (${e.ewtRate}%)` : ""}` : "—"}</td>
                  <td className="text-right tabular-nums">{formatCentavos(expenseCost(e))}</td>
                  {canVoid && (
                    <td className="pl-2">
                      {!e.voidedAt && (
                        <details>
                          <summary className="cursor-pointer text-xs text-red-700">Void</summary>
                          <form action={voidExpense.bind(null, e.id)} className="mt-1 flex gap-1">
                            <input className="input !py-1 text-xs" name="reason" placeholder="Why?" required maxLength={200} />
                            <button className="btn-danger !px-2 !py-1 text-xs">Void</button>
                          </form>
                        </details>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

const prevQ = (q: string, step: -1 | 1) => shiftPeriod({ kind: "quarter", key: q, start: "", end: "", label: "" }, step);

async function Tax({ quarter, canManage }: { quarter: string; canManage: boolean }) {
  const { start, end } = quarterRange(quarter);
  const [pl, payees, classes, staff] = await Promise.all([profitAndLoss(start, end), withholdingByPayee(start, end), salesVatClasses(), staffLine()]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link href={`/accounting?tab=tax&q=${prevQ(quarter, -1)}`} className="btn-secondary" aria-label="Previous quarter">←</Link>
        <span className="font-medium">{quarter.replace("-", " ")} <span className="muted font-normal">({start} to {end})</span></span>
        <Link href={`/accounting?tab=tax&q=${prevQ(quarter, 1)}`} className="btn-secondary" aria-label="Next quarter">→</Link>
        <PrintButton label="Print / PDF" className="btn-secondary" />
        <a className="btn-secondary" href={`/api/export/accounting-withholding?from=${start}&to=${end}`}>Withholding CSV</a>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="card text-sm">
          <h2 className="mb-2">VAT this quarter <span className="muted font-normal">(for 2550Q)</span></h2>
          <table className="w-full">
            <tbody>
              <Row label="VATable sales (net of VAT)" value={pl.sales.vatableSales} />
              <Row label="VAT-exempt sales" value={pl.sales.exemptSales} />
              {pl.sales.unsetSales > 0 && <Row label="Not set yet" value={pl.sales.unsetSales} />}
              <Row label="Output VAT" value={pl.vat.output} />
              <Row minus label="Input VAT (expenses)" value={pl.vat.input} />
              <Row strong label={pl.vat.payable >= 0 ? "VAT payable (estimate)" : "Excess input VAT (carry over)"} value={Math.abs(pl.vat.payable)} />
            </tbody>
          </table>
          <p className="muted mt-2 text-xs">
            Estimate from Billing and recorded expenses. The accountant still reconciles it with the sales invoices and the 2550Q.
            {" Input VAT on stock purchases (Inventory) is not included yet."}
          </p>
        </section>
        <section className="card text-sm">
          <h2 className="mb-2">Withholding on suppliers <span className="muted font-normal">(2307, 1601-EQ, QAP)</span></h2>
          {payees.length === 0 ? <p className="muted">Nothing withheld this quarter.</p> : (
            <table className="w-full">
              <thead className="text-left text-slate-500"><tr><th className="py-1">Payee</th><th className="text-right">Base</th><th className="text-right">Withheld</th></tr></thead>
              <tbody>
                {payees.map((p, i) => (
                  <tr key={i} className="border-t border-slate-100">
                    <td className="py-1 pr-2">{p.payee}<div className="muted text-xs">{p.payeeTin ? `TIN ${p.payeeTin}` : "No TIN"}{p.rate ? ` · ${p.rate}%` : ""} · {p.count} payment{p.count === 1 ? "" : "s"}</div></td>
                    <td className="text-right tabular-nums">{formatCentavos(p.base)}</td>
                    <td className="text-right tabular-nums">{formatCentavos(p.ewt)}</td>
                  </tr>
                ))}
                <tr className="border-t border-slate-100 font-semibold">
                  <td className="py-1">Total</td>
                  <td className="text-right tabular-nums">{formatCentavos(payees.reduce((s, p) => s + p.base, 0))}</td>
                  <td className="text-right tabular-nums">{formatCentavos(payees.reduce((s, p) => s + p.ewt, 0))}</td>
                </tr>
              </tbody>
            </table>
          )}
        </section>
      </div>

      <section className="card text-sm">
        <h2 className="mb-1">Is each service subject to VAT?</h2>
        <p className="muted mb-3">
          The app takes output VAT from here. The ₱1,000 face-to-face consult and online consults already include VAT, so 12/112 is
          taken. For Senior/PWD (₱800, no VAT), write &ldquo;Senior&rdquo; or &ldquo;PWD&rdquo; in the charge description.
        </p>
        <form action={saveSalesVat} className="space-y-2">
          <table className="w-full">
            <tbody>
              {[...SALES_GROUPS.map((g) => g.key), ...Object.keys(classes).filter((k) => !SALES_GROUPS.some((g) => g.key === k))].map((k) => (
                <tr key={k} className="border-t border-slate-100">
                  <td className="py-1 pr-2">{salesGroupLabel(k)}</td>
                  <td className="py-1">
                    <select name={`vat_${k}`} defaultValue={classes[k] ?? "UNSET"} className="input" disabled={!canManage} aria-label={`VAT for ${salesGroupLabel(k)}`}>
                      {SALES_VAT_CLASSES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {canManage && <button className="btn">Save</button>}
        </form>
      </section>
      <section className="card text-sm">
        <h2 className="mb-1">Where should the doctor and nurse daily rate go?</h2>
        <p className="muted mb-3">The doctor and nurse are paid a fixed rate per day. Ask the accountant whether it is a cost of service or an administrative expense.</p>
        <form action={saveStaffLine} className="flex flex-wrap items-center gap-2">
          <select name="staffLine" defaultValue={staff} className="input max-w-xs" disabled={!canManage} aria-label="Daily rate line">
            <option value="COST_OF_SERVICE">Cost of service</option>
            <option value="ADMIN">Administrative expenses</option>
          </select>
          {canManage && <button className="btn">Save</button>}
        </form>
      </section>
      <p className="muted text-xs">
        This does not include withholding on salaries (1601-C) or income tax (1702Q). Per the BIR, the monthly 2550M has been optional since 2023;
        the quarterly 2550Q is required.
      </p>
    </div>
  );
}

async function Year({ year }: { year: string }) {
  const months = await monthlyTrend(year);
  const sum = (f: (m: (typeof months)[number]) => number) => months.reduce((s, m) => s + f(m), 0);
  const cols: { label: string; f: (m: (typeof months)[number]) => number }[] = [
    { label: "Revenue", f: (m) => m.revenue },
    { label: "Cost of sales and service", f: (m) => m.costOfSalesAndService },
    { label: "Gross profit", f: (m) => m.grossProfit },
    { label: "Admin expenses", f: (m) => m.admin },
    { label: "Profit before tax", f: (m) => m.profitBeforeTax },
    { label: "Cash received", f: (m) => m.collected },
  ];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link href={`/accounting?tab=year&key=${Number(year) - 1}`} className="btn-secondary" aria-label="Previous year">←</Link>
        <span className="font-medium">{year}</span>
        <Link href={`/accounting?tab=year&key=${Number(year) + 1}`} className="btn-secondary" aria-label="Next year">→</Link>
        <PrintButton label="Print / PDF" className="btn-secondary" />
      </div>
      <section className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-slate-500">
            <tr><th className="py-1">Month</th>{cols.map((c) => <th key={c.label} className="text-right">{c.label}</th>)}</tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month} className="border-t border-slate-100">
                <td className="py-1 pr-2"><Link className="text-brand-700 hover:underline" href={`/accounting?tab=summary&period=month&key=${m.month}`}>{monthLabel(m.month)}</Link></td>
                {cols.map((c) => <td key={c.label} className={`text-right tabular-nums ${c.f(m) < 0 ? "text-red-700" : ""}`}>{formatCentavos(c.f(m))}</td>)}
              </tr>
            ))}
            <tr className="border-t-2 border-slate-300 font-semibold">
              <td className="py-1">Total</td>
              {cols.map((c) => <td key={c.label} className="text-right tabular-nums">{formatCentavos(sum(c.f))}</td>)}
            </tr>
          </tbody>
        </table>
        <p className="muted mt-2 text-xs">Income tax is computed for the full year; see Profit and loss → Year.</p>
      </section>
    </div>
  );
}

async function Services({ period, open, canManage }: { period: Period; open?: string; canManage: boolean }) {
  const [r, items] = await Promise.all([
    serviceProfit(period.start, period.end),
    canManage ? db.inventoryItem.findMany({ where: { active: true, kind: { in: ["SUPPLY", "MEDICINE"] } }, orderBy: [{ kind: "asc" }, { name: "asc" }], select: { id: true, name: true, unit: true, kind: true } }) : [],
  ]);
  const all = canManage ? await servicesWithCost(period.end) : [];
  const pct = (n: number | null) => (n == null ? "—" : `${n}%`);
  return (
    <div className="space-y-4">
      <PeriodPicker p={period} tab="services" csv={false} />
      <p className="muted">
        Direct cost of each service: the supplies and medicines used in one service, at current FIFO cost. It does not include the doctor and nurse
        (fixed daily rate). Services are counted from Billing charges and from treatment sessions that come from a package.
      </p>
      {r.rows.length === 0 ? <EmptyState>No services with a direct cost yet. {canManage ? "Add one below." : ""}</EmptyState> : (
        <section className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500">
              <tr><th className="py-1">Service</th><th className="text-right">Price (net of VAT)</th><th className="text-right">Direct cost</th><th className="text-right">Profit per service</th><th className="text-right">Margin</th><th className="text-right">Count</th><th className="text-right">Revenue</th><th className="text-right">Gross profit</th></tr>
            </thead>
            <tbody>
              {r.rows.map((s) => (
                <tr key={s.id} className="border-t border-slate-100">
                  <td className="py-1 pr-2"><a href={`#svc-${s.id}`} className="text-brand-700 hover:underline">{s.name}</a>{s.supplies.length === 0 && <div className="text-xs text-amber-700">No supplies yet</div>}</td>
                  <td className="text-right tabular-nums">{s.unitNet != null ? formatCentavos(s.unitNet) : "—"}</td>
                  <td className="text-right tabular-nums">{formatCentavos(s.unitCost)}</td>
                  <td className={`text-right tabular-nums ${(s.unitGross ?? 0) < 0 ? "text-red-700" : ""}`}>{s.unitGross != null ? formatCentavos(s.unitGross) : "—"}</td>
                  <td className="text-right tabular-nums">{pct(s.marginPct)}</td>
                  <td className="text-right tabular-nums">{s.count}{s.fromPackage > 0 && <div className="muted text-xs">{s.fromPackage} package</div>}</td>
                  <td className="text-right tabular-nums">{formatCentavos(s.revenue)}</td>
                  <td className={`text-right tabular-nums ${s.grossProfit < 0 ? "text-red-700" : ""}`}>{formatCentavos(s.grossProfit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {r.unmatchedRevenue > 0 && <p className="muted mt-2 text-xs">{formatCentavos(r.unmatchedRevenue)} of revenue does not match any service on the list.</p>}
        </section>
      )}

      {canManage && (
        <>
          {all.map((s) => (
            <details key={s.id} id={`svc-${s.id}`} className="card" open={open === s.id}>
              <summary className="cursor-pointer font-medium">{s.name} <span className="muted font-normal">· {s.pricePhp != null ? `regular ₱${s.pricePhp.toLocaleString("en-PH")} · ` : ""}{s.seniorPricePhp != null ? `Senior/PWD ₱${s.seniorPricePhp.toLocaleString("en-PH")} · ` : ""}direct cost {formatCentavos(s.unitCost)}{s.active ? "" : " · off"}</span></summary>
              <div className="mt-3 grid gap-4 lg:grid-cols-2">
                <div>
                  <h3 className="mb-2 text-sm font-semibold">Supplies and medicines per service</h3>
                  {s.supplies.length === 0 ? <p className="muted">None yet.</p> : (
                    <table className="w-full text-sm">
                      <tbody>
                        {s.supplies.map((x) => (
                          <tr key={x.id} className="border-t border-slate-100">
                            <td className="py-1 pr-2">{x.name}<div className="muted text-xs">{x.qty} {x.unit} × {formatCentavos(x.unitCost)}</div></td>
                            <td className="text-right tabular-nums">{formatCentavos(x.cost)}</td>
                            <td className="pl-2 text-right"><form action={removeSupply.bind(null, s.id, x.id)}><button className="text-xs text-red-700 hover:underline">Remove</button></form></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  <form action={setSupply.bind(null, s.id)} className="mt-3 flex flex-wrap gap-2">
                    <select name="itemId" className="input max-w-xs" required defaultValue="" aria-label="Supply or medicine">
                      <option value="" disabled>Supply or medicine…</option>
                      {items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
                    </select>
                    <input name="qty" className="input w-24" inputMode="decimal" placeholder="Qty" required aria-label="Quantity" />
                    <button className="btn-secondary">Add / update</button>
                  </form>
                  {items.length === 0 && <p className="muted mt-1 text-xs">Add supplies and medicines in Inventory first.</p>}
                </div>
                <ServiceForm s={s} />
              </div>
            </details>
          ))}
          <details className="card" open={all.length === 0}>
            <summary className="cursor-pointer font-medium">+ Add a service</summary>
            <div className="mt-3"><ServiceForm /></div>
          </details>
        </>
      )}
    </div>
  );
}

function ServiceForm({ s }: { s?: { id: string; name: string; matchText: string; pricePhp: number | null; seniorPricePhp: number | null; notes: string | null; active: boolean } }) {
  return (
    <div>
      <form action={saveService.bind(null, s?.id ?? null)} className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">Service name</label><input className="input" name="name" defaultValue={s?.name} required maxLength={100} placeholder="e.g. IV drip, Vector scan" /></div>
        <div><label className="label">Word to look for in Billing</label><input className="input" name="matchText" defaultValue={s?.matchText} maxLength={100} placeholder="same as the name if blank" /></div>
        <div><label className="label">Price, regular patient (₱, VAT included)</label><input className="input" name="pricePhp" inputMode="numeric" defaultValue={s?.pricePhp ?? ""} placeholder="blank if not known yet" /></div>
        <div><label className="label">Price, Senior/PWD (₱, no VAT, after discount)</label><input className="input" name="seniorPricePhp" inputMode="numeric" defaultValue={s?.seniorPricePhp ?? ""} /></div>
        <div>
          <label className="label">Status</label>
          <select className="input" name="active" defaultValue={s?.active === false ? "0" : "1"}><option value="1">Active</option><option value="0">Off</option></select>
        </div>
        <div className="sm:col-span-2"><label className="label">Notes</label><input className="input" name="notes" defaultValue={s?.notes ?? ""} maxLength={300} /></div>
        <div className="sm:col-span-2"><button className="btn">{s ? "Save" : "Add service"}</button></div>
      </form>
      {s && <form action={deleteService.bind(null, s.id)} className="mt-2"><button className="text-xs text-red-700 hover:underline">Delete service</button></form>}
    </div>
  );
}
