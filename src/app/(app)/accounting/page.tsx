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
  { key: "expenses", label: "Gastos (expenses)" },
  { key: "services", label: "Kada service" },
  { key: "tax", label: "VAT at withholding" },
  { key: "year", label: "Buong taon" },
];

export default async function AccountingPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requirePermission("accounting:read");
  const sp = await searchParams;
  const tab = TABS.find((t) => t.key === sp.tab)?.key ?? "summary";
  await audit({ userId: user.id, action: "VIEW", entity: "Report", detail: `accounting:${tab}` });
  const today = todayManila();

  return (
    <>
      <PageHeader title="Accounting" subtitle="Kita, gastos, VAT at withholding ng Clinica Medica 101 Inc." />
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200 print:hidden">
        {TABS.map((t) => (
          <Link key={t.key} href={`/accounting?tab=${t.key}`} className={`shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${tab === t.key ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500"}`}>
            {t.label}
          </Link>
        ))}
      </div>
      {sp.error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{sp.error}</p>}
      {sp.saved && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{sp.saved === "void" ? "Na-void ang gastos." : "Na-save."}</p>}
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
            {k === "month" ? "Buwan" : k === "quarter" ? "Quarter" : "Taon"}
          </Link>
        ))}
      </div>
      <Link href={href(p.kind, shiftPeriod(p, -1))} className="btn-secondary" aria-label="Nakaraan">←</Link>
      <span className="font-medium">{p.label}</span>
      <Link href={href(p.kind, shiftPeriod(p, 1))} className="btn-secondary" aria-label="Susunod">→</Link>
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
        <Tile label="Revenue (bawas VAT)" value={pl.sales.net} />
        <Tile label="Gross profit" value={pl.grossProfit} tone={pl.grossProfit < 0 ? "red" : undefined} />
        <Tile label="Profit (loss) bago income tax" value={pl.profitBeforeTax} tone={pl.profitBeforeTax < 0 ? "red" : "green"} />
        <Tile label="Cash na pumasok" value={pl.cash.collected} />
      </div>
      {unset.length > 0 && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Hindi pa naka-set kung may VAT ang: {unset.map(salesGroupLabel).join(", ")}. Buo muna ang halaga nila rito.{" "}
          <Link className="underline" href="/accounting?tab=tax">I-set sa VAT at withholding</Link>.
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
              {pl.sales.rows.length === 0 && <Row indent muted label="Walang sales" value={0} />}
              <Row strong label="Revenue" value={pl.sales.net} />
              <H>Cost of sales and service</H>
              <Row indent label="Gamot at products na nabenta (FIFO)" value={pl.inventory.sold} />
              {pl.inventory.losses !== 0 && <Row indent label="Expired, sira at kulang sa bilang" value={pl.inventory.losses} />}
              <Row indent label="Cost of sales" value={pl.costOfSales} />
              <Row indent label="Supplies at gamot na nagamit sa services (FIFO)" value={pl.inventory.used} />
              {EXPENSE_CATEGORIES.filter((c) => pl.costOfServiceByCategory[c.key]).map((c) => (
                <Row key={c.key} indent label={c.label.replace(" (cost of service)", "")} value={pl.costOfServiceByCategory[c.key]} />
              ))}
              <Row indent label="Cost of service" value={pl.costOfService} />
              <Row strong minus label="Total cost of sales and service" value={pl.costOfSales + pl.costOfService} />
              <tr><td colSpan={2} className="muted pb-1 pl-4 text-xs">
                Inventory: simula {formatCentavos(pl.inventory.begin)} + binili {formatCentavos(pl.inventory.purchases)} − natira {formatCentavos(pl.inventory.end)}
              </td></tr>
              <Row strong label="Gross profit" value={pl.grossProfit} />
              <H>Administrative expenses (bawas input VAT)</H>
              {[...EXPENSE_CATEGORIES.map((c) => c.key as string), "DEPRECIATION"].filter((k) => pl.adminByCategory[k]).map((k) => (
                <Row key={k} indent label={expenseCategoryLabel(k)} value={pl.adminByCategory[k]} />
              ))}
              {pl.adminExpenses === 0 && <Row indent muted label="Walang naitalang gastos" value={0} />}
              <Row strong minus label="Total administrative expenses" value={pl.adminExpenses} />
              <Row strong label="Profit (loss) before tax" value={pl.profitBeforeTax} />
              <Row minus label={<>Income tax (estimate, {pl.incomeTax.basis === "MCIT" ? `MCIT ${MCIT_RATE}% ng gross profit` : `RCIT ${RCIT_RATE}%`})</>} value={pl.incomeTax.tax} />
              <Row strong label="Net income (loss)" value={pl.netIncome} />
            </tbody>
          </table>
          <p className="muted mt-2 text-xs">
            Ayon sa accounting policies ng audited FS: accrual, revenue bawas VAT, inventory sa FIFO, equipment na 5 taon ang depreciation,
            at income tax na mas mataas sa RCIT {RCIT_RATE}% o MCIT {MCIT_RATE}%. Working numbers ito para sa clinic at accountant, hindi ang audited FS o BIR return.
          </p>
        </section>
        <div className="space-y-4">
          <section className="card text-sm">
            <h2 className="mb-2">VAT at withholding</h2>
            <table className="w-full">
              <tbody>
                <Row label="Output VAT (sa sales)" value={pl.vat.output} />
                <Row minus label="Input VAT (sa VAT invoices ng gastos)" value={pl.vat.input} />
                <Row strong label={pl.vat.payable >= 0 ? "VAT na babayaran (estimate)" : "Sobrang input VAT (carry over)"} value={Math.abs(pl.vat.payable)} />
                <Row label="Withholding na kinaltas sa suppliers (ire-remit)" value={pl.ewtWithheld} />
              </tbody>
            </table>
            <p className="muted mt-2 text-xs">Wala pa rito ang input VAT ng stock purchases sa Inventory.</p>
          </section>
          <section className="card text-sm">
            <h2 className="mb-2">Cash</h2>
            <table className="w-full">
              <tbody>
                {PAYMENT_METHODS.map((m) => <Row key={m.key} indent label={`Natanggap: ${m.label}`} value={pl.cash.collectedByMethod[m.key] ?? 0} />)}
                {pl.konsultaWithoutRecord > 0 && <Row indent label="Online konsulta GCash (walang patient record)" value={pl.konsultaWithoutRecord} />}
                <Row strong label="Total na pumasok" value={pl.cash.collected} />
                <Row minus label="Binayad sa gastos, equipment at stock (bawas withholding)" value={pl.cash.paidOut} />
                <Row strong label="Net cash" value={pl.cash.net} />
                {pl.cash.paidByStockholders > 0 && <Row muted label="Binayaran ng stockholders (advances, hindi galing sa clinic)" value={pl.cash.paidByStockholders} />}
              </tbody>
            </table>
          </section>
          {ppe.length > 0 && (
            <section className="card text-sm">
              <h2 className="mb-2">Property and equipment <span className="muted font-normal">(hanggang {period.end})</span></h2>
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
        <Link href={`/accounting?tab=expenses&month=${prevM(month, -1)}`} className="btn-secondary" aria-label="Nakaraang buwan">←</Link>
        <form className="flex gap-2"><input type="hidden" name="tab" value="expenses" /><input className="input" type="month" name="month" defaultValue={month} /><button className="btn-secondary">Go</button></form>
        <Link href={`/accounting?tab=expenses&month=${prevM(month, 1)}`} className="btn-secondary" aria-label="Susunod na buwan">→</Link>
        <a className="btn-secondary" href={`/api/export/accounting-expenses?from=${start}&to=${end}`}>CSV para sa accountant</a>
      </div>

      {canWrite && (
        <details className="card" open={live.length === 0}>
          <summary className="cursor-pointer font-medium">+ Magtala ng gastos</summary>
          <form action={addExpense} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div><label className="label" htmlFor="date">Petsa</label><input id="date" className="input" type="date" name="date" defaultValue={defaultDate} required /></div>
            <div>
              <label className="label" htmlFor="category">Category</label>
              <select id="category" className="input" name="category" required defaultValue="">
                <option value="" disabled>Pumili…</option>
                {([["COST_OF_SERVICE", "Cost of service"], ["ADMIN", "Administrative expenses"], ["CAPITAL", "Property and equipment"], ["NONE", "Hindi gastos"]] as const).map(([fn, label]) => (
                  <optgroup key={fn} label={label}>
                    {EXPENSE_CATEGORIES.filter((c) => c.fn === fn).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                  </optgroup>
                ))}
              </select>
            </div>
            <div><label className="label" htmlFor="description">Para saan</label><input id="description" className="input" name="description" maxLength={160} placeholder="hal. Renta ng Unit 1101, Enero" required /></div>
            <div><label className="label" htmlFor="payee">Binayaran (supplier o tao)</label><input id="payee" className="input" name="payee" maxLength={120} required /></div>
            <div><label className="label" htmlFor="payeeTin">TIN ng binayaran <span className="muted font-normal">(kung may resibo)</span></label><input id="payeeTin" className="input" name="payeeTin" inputMode="numeric" placeholder="000-000-000-00000" /></div>
            <div><label className="label" htmlFor="invoiceNo">Invoice / OR no.</label><input id="invoiceNo" className="input" name="invoiceNo" maxLength={40} /></div>
            <div><label className="label" htmlFor="gross">Halaga sa resibo (₱, kasama VAT)</label><input id="gross" className="input" name="gross" inputMode="decimal" placeholder="0.00" required /></div>
            <div>
              <label className="label" htmlFor="vatClass">VAT sa resibo</label>
              <select id="vatClass" className="input" name="vatClass" defaultValue="VATABLE">
                {VAT_CLASSES.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}
              </select>
            </div>
            <div><label className="label" htmlFor="inputVat">Input VAT (₱) <span className="muted font-normal">(nasa VAT invoice)</span></label><input id="inputVat" className="input" name="inputVat" inputMode="decimal" placeholder="halaga × 12/112" /></div>
            <div><label className="label" htmlFor="ewtRate">Withholding rate <span className="muted font-normal">(kung kinaltasan)</span></label>
              <select id="ewtRate" className="input" name="ewtRate" defaultValue="">
                <option value="">Wala</option>
                <option value="1">1% (goods)</option>
                <option value="2">2% (services)</option>
                <option value="5">5% (rent)</option>
                <option value="10">10% (professional fee)</option>
                <option value="15">15% (professional fee, mataas ang kita)</option>
              </select>
            </div>
            <div><label className="label" htmlFor="ewt">Withholding na kinaltas (₱)</label><input id="ewt" className="input" name="ewt" inputMode="decimal" placeholder="0.00" /></div>
            <div>
              <label className="label" htmlFor="method">Paano binayaran</label>
              <select id="method" className="input" name="method" defaultValue="CASH">
                {EXPENSE_METHODS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </select>
            </div>
            <div><label className="label" htmlFor="reference">Reference / cheque no.</label><input id="reference" className="input" name="reference" maxLength={60} /></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="notes">Notes</label><input id="notes" className="input" name="notes" maxLength={300} /></div>
            <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-3">
              <button className="btn">I-save ang gastos</button>
              <span className="muted text-xs">Ang input VAT ay 12/112 ng halaga sa VAT invoice. Ang withholding ay kinukuwenta sa halagang walang VAT.</span>
            </div>
          </form>
        </details>
      )}

      <section className="card grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div><div className="muted">Gastos sa {monthLabel(month)}</div><div className="text-xl font-semibold">{formatCentavos(total)}</div></div>
        <div><div className="muted">Input VAT</div><div className="font-medium">{formatCentavos(vat)}</div></div>
        <div><div className="muted">Withholding na ire-remit</div><div className="font-medium">{formatCentavos(ewt)}</div></div>
        <div><div className="muted">Bilang</div><div className="font-medium">{live.length}</div></div>
      </section>

      {rows.length === 0 ? <EmptyState>Wala pang gastos na naitala sa buwang ito.</EmptyState> : (
        <section className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500">
              <tr><th className="py-1">Petsa</th><th>Category</th><th>Para saan / binayaran</th><th>VAT</th><th className="text-right">Halaga</th><th className="text-right">Input VAT</th><th className="text-right">Withholding</th><th className="text-right">Cost</th>{canVoid && <th />}</tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className={`border-t border-slate-100 align-top ${e.voidedAt ? "text-slate-400 line-through" : ""}`}>
                  <td className="py-1 pr-2 whitespace-nowrap">{e.date}</td>
                  <td className="pr-2">{expenseCategoryLabel(e.category).split(" (")[0].split(":")[0]}{expenseFunction(e.category) === "CAPITAL" && <div className="muted text-xs">Equipment, may depreciation</div>}</td>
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
                            <input className="input !py-1 text-xs" name="reason" placeholder="Bakit?" required maxLength={200} />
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
        <Link href={`/accounting?tab=tax&q=${prevQ(quarter, -1)}`} className="btn-secondary" aria-label="Nakaraang quarter">←</Link>
        <span className="font-medium">{quarter.replace("-", " ")} <span className="muted font-normal">({start} to {end})</span></span>
        <Link href={`/accounting?tab=tax&q=${prevQ(quarter, 1)}`} className="btn-secondary" aria-label="Susunod na quarter">→</Link>
        <PrintButton label="Print / PDF" className="btn-secondary" />
        <a className="btn-secondary" href={`/api/export/accounting-withholding?from=${start}&to=${end}`}>Withholding CSV</a>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="card text-sm">
          <h2 className="mb-2">VAT ngayong quarter <span className="muted font-normal">(para sa 2550Q)</span></h2>
          <table className="w-full">
            <tbody>
              <Row label="VATable sales (bawas VAT)" value={pl.sales.vatableSales} />
              <Row label="VAT-exempt sales" value={pl.sales.exemptSales} />
              {pl.sales.unsetSales > 0 && <Row label="Hindi pa naka-set" value={pl.sales.unsetSales} />}
              <Row label="Output VAT" value={pl.vat.output} />
              <Row minus label="Input VAT (gastos)" value={pl.vat.input} />
              <Row strong label={pl.vat.payable >= 0 ? "VAT na babayaran (estimate)" : "Sobrang input VAT (carry over)"} value={Math.abs(pl.vat.payable)} />
            </tbody>
          </table>
          <p className="muted mt-2 text-xs">
            Estimate mula sa Billing at sa naitalang gastos. Ang accountant pa rin ang magtutugma sa mga sales invoice at sa 2550Q.
            {" Wala pa rito ang input VAT ng stock purchases (Inventory)."}
          </p>
        </section>
        <section className="card text-sm">
          <h2 className="mb-2">Withholding sa suppliers <span className="muted font-normal">(2307, 1601-EQ, QAP)</span></h2>
          {payees.length === 0 ? <p className="muted">Walang kinaltasan ngayong quarter.</p> : (
            <table className="w-full">
              <thead className="text-left text-slate-500"><tr><th className="py-1">Binayaran</th><th className="text-right">Base</th><th className="text-right">Kinaltas</th></tr></thead>
              <tbody>
                {payees.map((p, i) => (
                  <tr key={i} className="border-t border-slate-100">
                    <td className="py-1 pr-2">{p.payee}<div className="muted text-xs">{p.payeeTin ? `TIN ${p.payeeTin}` : "Walang TIN"}{p.rate ? ` · ${p.rate}%` : ""} · {p.count} bayad</div></td>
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
        <h2 className="mb-1">May VAT ba ang bawat serbisyo?</h2>
        <p className="muted mb-3">
          Dito nakukuha ng app ang output VAT. Ang ₱1,000 na face to face at ang online konsulta ay kasama na ang VAT, kaya 12/112 ang
          kinukuha. Para sa Senior/PWD (₱800, walang VAT), isulat ang &ldquo;Senior&rdquo; o &ldquo;PWD&rdquo; sa description ng charge.
        </p>
        <form action={saveSalesVat} className="space-y-2">
          <table className="w-full">
            <tbody>
              {[...SALES_GROUPS.map((g) => g.key), ...Object.keys(classes).filter((k) => !SALES_GROUPS.some((g) => g.key === k))].map((k) => (
                <tr key={k} className="border-t border-slate-100">
                  <td className="py-1 pr-2">{salesGroupLabel(k)}</td>
                  <td className="py-1">
                    <select name={`vat_${k}`} defaultValue={classes[k] ?? "UNSET"} className="input" disabled={!canManage} aria-label={`VAT ng ${salesGroupLabel(k)}`}>
                      {SALES_VAT_CLASSES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {canManage && <button className="btn">I-save</button>}
        </form>
      </section>
      <section className="card text-sm">
        <h2 className="mb-1">Saan ilalagay ang daily rate ng doctor at nurse?</h2>
        <p className="muted mb-3">Fixed per day ang bayad sa doctor at nurse. Itanong sa accountant kung cost of service o administrative expense.</p>
        <form action={saveStaffLine} className="flex flex-wrap items-center gap-2">
          <select name="staffLine" defaultValue={staff} className="input max-w-xs" disabled={!canManage} aria-label="Linya ng daily rate">
            <option value="COST_OF_SERVICE">Cost of service</option>
            <option value="ADMIN">Administrative expenses</option>
          </select>
          {canManage && <button className="btn">I-save</button>}
        </form>
      </section>
      <p className="muted text-xs">
        Hindi kasama rito ang withholding sa sweldo (1601-C) at ang income tax (1702Q). Ayon sa BIR, optional na ang monthly 2550M mula 2023;
        quarterly 2550Q ang kailangan.
      </p>
    </div>
  );
}

async function Year({ year }: { year: string }) {
  const months = await monthlyTrend(year);
  const sum = (f: (m: (typeof months)[number]) => number) => months.reduce((s, m) => s + f(m), 0);
  const cols: { label: string; f: (m: (typeof months)[number]) => number }[] = [
    { label: "Revenue", f: (m) => m.revenue },
    { label: "Cost of sales at service", f: (m) => m.costOfSalesAndService },
    { label: "Gross profit", f: (m) => m.grossProfit },
    { label: "Admin expenses", f: (m) => m.admin },
    { label: "Profit bago tax", f: (m) => m.profitBeforeTax },
    { label: "Cash na pumasok", f: (m) => m.collected },
  ];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link href={`/accounting?tab=year&key=${Number(year) - 1}`} className="btn-secondary" aria-label="Nakaraang taon">←</Link>
        <span className="font-medium">{year}</span>
        <Link href={`/accounting?tab=year&key=${Number(year) + 1}`} className="btn-secondary" aria-label="Susunod na taon">→</Link>
        <PrintButton label="Print / PDF" className="btn-secondary" />
      </div>
      <section className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-slate-500">
            <tr><th className="py-1">Buwan</th>{cols.map((c) => <th key={c.label} className="text-right">{c.label}</th>)}</tr>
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
        <p className="muted mt-2 text-xs">Ang income tax ay kinukuwenta sa buong taon; tingnan ang Profit and loss → Taon.</p>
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
        Direct cost ng bawat service: ang supplies at gamot na nagagamit sa isang service, sa FIFO cost ngayon. Hindi kasama ang doctor at nurse
        (fixed daily rate). Binibilang ang service mula sa charges sa Billing at sa treatment sessions na galing sa package.
      </p>
      {r.rows.length === 0 ? <EmptyState>Wala pang service na may direct cost. {canManage ? "Magdagdag sa ibaba." : ""}</EmptyState> : (
        <section className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500">
              <tr><th className="py-1">Service</th><th className="text-right">Presyo (bawas VAT)</th><th className="text-right">Direct cost</th><th className="text-right">Kita kada isa</th><th className="text-right">Margin</th><th className="text-right">Ilan</th><th className="text-right">Revenue</th><th className="text-right">Gross profit</th></tr>
            </thead>
            <tbody>
              {r.rows.map((s) => (
                <tr key={s.id} className="border-t border-slate-100">
                  <td className="py-1 pr-2"><a href={`#svc-${s.id}`} className="text-brand-700 hover:underline">{s.name}</a>{s.supplies.length === 0 && <div className="text-xs text-amber-700">Wala pang supplies</div>}</td>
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
          {r.unmatchedRevenue > 0 && <p className="muted mt-2 text-xs">{formatCentavos(r.unmatchedRevenue)} na revenue ang hindi tugma sa kahit anong service sa listahan.</p>}
        </section>
      )}

      {canManage && (
        <>
          {all.map((s) => (
            <details key={s.id} id={`svc-${s.id}`} className="card" open={open === s.id}>
              <summary className="cursor-pointer font-medium">{s.name} <span className="muted font-normal">· {s.pricePhp != null ? `regular ₱${s.pricePhp.toLocaleString("en-PH")} · ` : ""}{s.seniorPricePhp != null ? `Senior/PWD ₱${s.seniorPricePhp.toLocaleString("en-PH")} · ` : ""}direct cost {formatCentavos(s.unitCost)}{s.active ? "" : " · naka-off"}</span></summary>
              <div className="mt-3 grid gap-4 lg:grid-cols-2">
                <div>
                  <h3 className="mb-2 text-sm font-semibold">Supplies at gamot kada isang service</h3>
                  {s.supplies.length === 0 ? <p className="muted">Wala pa.</p> : (
                    <table className="w-full text-sm">
                      <tbody>
                        {s.supplies.map((x) => (
                          <tr key={x.id} className="border-t border-slate-100">
                            <td className="py-1 pr-2">{x.name}<div className="muted text-xs">{x.qty} {x.unit} × {formatCentavos(x.unitCost)}</div></td>
                            <td className="text-right tabular-nums">{formatCentavos(x.cost)}</td>
                            <td className="pl-2 text-right"><form action={removeSupply.bind(null, s.id, x.id)}><button className="text-xs text-red-700 hover:underline">Alisin</button></form></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  <form action={setSupply.bind(null, s.id)} className="mt-3 flex flex-wrap gap-2">
                    <select name="itemId" className="input max-w-xs" required defaultValue="" aria-label="Supply o gamot">
                      <option value="" disabled>Supply o gamot…</option>
                      {items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
                    </select>
                    <input name="qty" className="input w-24" inputMode="decimal" placeholder="Ilan" required aria-label="Ilan" />
                    <button className="btn-secondary">Idagdag / palitan</button>
                  </form>
                  {items.length === 0 && <p className="muted mt-1 text-xs">Magdagdag muna ng supplies at gamot sa Inventory.</p>}
                </div>
                <ServiceForm s={s} />
              </div>
            </details>
          ))}
          <details className="card" open={all.length === 0}>
            <summary className="cursor-pointer font-medium">+ Magdagdag ng service</summary>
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
        <div><label className="label">Pangalan ng service</label><input className="input" name="name" defaultValue={s?.name} required maxLength={100} placeholder="hal. IV drip, Vector scan" /></div>
        <div><label className="label">Salitang hahanapin sa Billing</label><input className="input" name="matchText" defaultValue={s?.matchText} maxLength={100} placeholder="pareho sa pangalan kung blangko" /></div>
        <div><label className="label">Presyo, regular na pasyente (₱, kasama VAT)</label><input className="input" name="pricePhp" inputMode="numeric" defaultValue={s?.pricePhp ?? ""} placeholder="blangko kung hindi pa alam" /></div>
        <div><label className="label">Presyo, Senior/PWD (₱, walang VAT, bawas na ang discount)</label><input className="input" name="seniorPricePhp" inputMode="numeric" defaultValue={s?.seniorPricePhp ?? ""} /></div>
        <div>
          <label className="label">Status</label>
          <select className="input" name="active" defaultValue={s?.active === false ? "0" : "1"}><option value="1">Ginagamit</option><option value="0">Naka-off</option></select>
        </div>
        <div className="sm:col-span-2"><label className="label">Notes</label><input className="input" name="notes" defaultValue={s?.notes ?? ""} maxLength={300} /></div>
        <div className="sm:col-span-2"><button className="btn">{s ? "I-save" : "Idagdag ang service"}</button></div>
      </form>
      {s && <form action={deleteService.bind(null, s.id)} className="mt-2"><button className="text-xs text-red-700 hover:underline">Burahin ang service</button></form>}
    </div>
  );
}
