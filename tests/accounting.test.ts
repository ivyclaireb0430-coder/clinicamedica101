import { describe, expect, it } from "vitest";
import {
  checkExpense, ewtOn, expenseCost, expensePaidOut, parsePesos, periodFor, quarterOf, quarterRange, readSalesVat, salesGroupOf,
  shiftPeriod, splitSalesVat, vatInGross,
} from "@/lib/accounting";
import { can } from "@/lib/roles";

describe("peso amounts in centavos", () => {
  it("parses what staff type", () => {
    expect(parsePesos("1500")).toBe(150000);
    expect(parsePesos("1,500.5")).toBe(150050);
    expect(parsePesos("₱ 12,345.67")).toBe(1234567);
    expect(parsePesos("12.345")).toBeNull();
    expect(parsePesos("-5")).toBeNull();
    expect(parsePesos("abc")).toBeNull();
    expect(parsePesos("")).toBeNull();
  });
});

describe("VAT and withholding", () => {
  it("takes 12/112 out of a VAT-inclusive amount", () => {
    expect(vatInGross(112000)).toBe(12000); // ₱1,120 → ₱120
    expect(vatInGross(50000)).toBe(5357); // ₱500 → ₱53.57
  });
  it("withholds on the amount before VAT", () => {
    // ₱56,000 rent with VAT: base ₱50,000, 5% = ₱2,500
    expect(ewtOn(5600000, 600000, 5)).toBe(250000);
  });
  it("counts cost net of input VAT and cash net of withholding", () => {
    const e = { grossCentavos: 5600000, inputVatCentavos: 600000, ewtCentavos: 250000, vatClass: "VATABLE" };
    expect(expenseCost(e)).toBe(5000000);
    expect(expensePaidOut(e)).toBe(5350000);
    expect(expenseCost({ ...e, vatClass: "NONE", inputVatCentavos: 0 })).toBe(5600000);
  });
  it("rejects impossible entries", () => {
    const ok = { grossCentavos: 112000, inputVatCentavos: 12000, ewtCentavos: 0, vatClass: "VATABLE" };
    expect(checkExpense(ok)).toBeNull();
    expect(checkExpense({ ...ok, grossCentavos: 0 })).toMatch(/more than ₱0/);
    expect(checkExpense({ ...ok, vatClass: "NONE" })).toMatch(/VAT invoice/);
    expect(checkExpense({ ...ok, inputVatCentavos: 20000 })).toMatch(/12\/112/);
    expect(checkExpense({ ...ok, ewtCentavos: 112000 })).toMatch(/withholding/);
  });
});

describe("sales VAT per fee group", () => {
  it("puts online konsulta and senior/PWD in their own groups", () => {
    expect(salesGroupOf({ category: "CONSULTATION", description: "Online konsulta: Chat" })).toBe("ONLINE_KONSULTA");
    expect(salesGroupOf({ category: "CONSULTATION", description: "Initial consultation (Senior)" })).toBe("SENIOR_PWD");
    expect(salesGroupOf({ category: "SESSION", description: "IV drip - PWD" })).toBe("SENIOR_PWD");
    expect(salesGroupOf({ category: "CONSULTATION", description: "Initial consultation" })).toBe("CONSULTATION");
    expect(salesGroupOf({ category: "OTHER", description: "Seniority test" })).toBe("OTHER");
  });
  it("uses the owner's answers as defaults and leaves the rest unset", () => {
    const c = readSalesVat(null);
    expect(c.ONLINE_KONSULTA).toBe("INCLUSIVE");
    expect(c.CONSULTATION).toBe("INCLUSIVE");
    expect(c.SENIOR_PWD).toBe("EXEMPT");
    expect(c.SESSION).toBe("INCLUSIVE");
    expect(readSalesVat('{"CONSULTATION":"EXCLUSIVE","PRODUCT":"EXEMPT"}')).toMatchObject({ CONSULTATION: "EXCLUSIVE", PRODUCT: "EXEMPT" });
    expect(readSalesVat("not json").CONSULTATION).toBe("INCLUSIVE");
  });
  it("splits inclusive, adds exclusive, skips exempt, flags unset", () => {
    const r = splitSalesVat(
      [{ group: "ONLINE_KONSULTA", billedPhp: 1120 }, { group: "CONSULTATION", billedPhp: 1000 }, { group: "SENIOR_PWD", billedPhp: 800 }, { group: "SESSION", billedPhp: 5000 }],
      { ...readSalesVat(null), CONSULTATION: "EXCLUSIVE", SESSION: "UNSET" },
    );
    expect(r.rows.map((x) => [x.group, x.vat, x.net])).toEqual([
      ["ONLINE_KONSULTA", 12000, 100000],
      ["CONSULTATION", 12000, 100000],
      ["SENIOR_PWD", 0, 80000],
      ["SESSION", 0, 500000],
    ]);
    expect(r.outputVat).toBe(24000);
    expect(r.vatableSales).toBe(200000);
    expect(r.exemptSales).toBe(80000);
    expect(r.unsetGroups).toEqual(["SESSION"]);
  });
});

describe("face to face ₱1,000 (VAT inside)", () => {
  it("takes ₱107.14 VAT out by default", () => {
    const r = splitSalesVat([{ group: "CONSULTATION", billedPhp: 1000 }], readSalesVat(null));
    expect(r.rows[0]).toMatchObject({ vat: 10714, net: 89286 });
  });
});

describe("periods", () => {
  it("handles quarters and years", () => {
    expect(quarterOf("2027-05-14")).toBe("2027-Q2");
    expect(quarterRange("2027-Q1")).toEqual({ start: "2027-01-01", end: "2027-03-31" });
    expect(quarterRange("2028-Q1").end).toBe("2028-03-31");
    const q = periodFor("quarter", "2027-Q1", "2027-01-01");
    expect(shiftPeriod(q, -1)).toBe("2026-Q4");
    expect(shiftPeriod(periodFor("month", "2027-12", "2027-01-01"), 1)).toBe("2028-01");
    expect(periodFor("year", undefined, "2027-06-01")).toMatchObject({ start: "2027-01-01", end: "2027-12-31" });
    expect(periodFor("month", "bad", "2027-02-10")).toMatchObject({ start: "2027-02-01", end: "2027-02-28" });
  });
});

describe("who sees accounting", () => {
  it("is owner only for now", () => {
    expect(can("OWNER", "accounting:read")).toBe(true);
    expect(can("OWNER", "accounting:manage")).toBe(true);
    for (const r of ["DOCTOR", "FRONT_DESK", "NURSE"]) expect(can(r, "accounting:read")).toBe(false);
  });
});

import { carryingAmount, depreciationIn, expenseFunction, incomeTaxEstimate } from "@/lib/accounting";
import { fifoValue } from "@/lib/accounting-cogs";

describe("accounting policies", () => {
  it("depreciates equipment straight-line over 5 years from the month bought", () => {
    const cost = 6000000; // ₱60,000
    expect(depreciationIn(cost, "2027-01-15", "2027-01-01", "2027-01-31")).toBe(100000); // ₱1,000 a month
    expect(depreciationIn(cost, "2027-01-15", "2027-01-01", "2027-12-31")).toBe(1200000);
    expect(depreciationIn(cost, "2027-01-15", "2026-12-01", "2026-12-31")).toBe(0);
    expect(depreciationIn(cost, "2027-01-15", "2031-12-01", "2032-06-30")).toBe(100000); // last month, then nothing
    expect(carryingAmount(cost, "2027-01-15", "2031-12-31")).toBe(0);
    expect(carryingAmount(cost, "2027-01-15", "2027-06-30")).toBe(cost - 600000);
  });
  it("sorts categories into cost of service, admin, equipment and non-expenses", () => {
    expect(expenseFunction("DOCTOR_NURSE_DAILY")).toBe("COST_OF_SERVICE");
    expect(expenseFunction("DOCTOR_NURSE_DAILY", "ADMIN")).toBe("ADMIN");
    expect(expenseFunction("SALARIES", "COST_OF_SERVICE")).toBe("ADMIN");
    expect(expenseFunction("ASSOCIATION_DUES")).toBe("ADMIN");
    expect(expenseFunction("EQUIPMENT")).toBe("CAPITAL");
    expect(expenseFunction("BIR_REMITTANCE")).toBe("NONE");
  });
  it("takes the higher of 20% RCIT and 2% MCIT on gross profit", () => {
    expect(incomeTaxEstimate(-10000000, 50000000)).toMatchObject({ tax: 1000000, basis: "MCIT" }); // loss year: MCIT
    expect(incomeTaxEstimate(50000000, 100000000)).toMatchObject({ tax: 10000000, basis: "RCIT" });
  });
  it("does not count stockholder-paid bills as clinic cash out", () => {
    expect(expensePaidOut({ grossCentavos: 10000, inputVatCentavos: 0, ewtCentavos: 0, vatClass: "NONE", method: "STOCKHOLDER" })).toBe(0);
  });
  it("values stock at FIFO cost", () => {
    const at = (d: string) => new Date(`${d}T00:00:00Z`);
    const m = [
      { type: "PURCHASE", qty: 10, date: "2027-01-02", unitCostPhp: 10, totalCostPhp: 100, createdAt: at("2027-01-02") },
      { type: "PURCHASE", qty: 10, date: "2027-01-10", unitCostPhp: 12, totalCostPhp: 125, createdAt: at("2027-01-10") }, // ₱12.50 each
      { type: "USE", qty: -15, date: "2027-01-20", unitCostPhp: null, totalCostPhp: null, createdAt: at("2027-01-20") },
    ];
    expect(fifoValue(m, 12, "2027-01-15")).toBe(22500); // all 20 on hand
    expect(fifoValue(m, 12, "2027-01-31")).toBe(6250); // 5 left from the ₱12.50 lot
    expect(fifoValue([{ type: "ADJUST", qty: 4, date: "2027-01-01", unitCostPhp: null, totalCostPhp: null, createdAt: at("2027-01-01") }], 30, "2027-01-31")).toBe(12000);
  });
});

import { fifoRun } from "@/lib/accounting-cogs";

describe("stock taken out, split by use", () => {
  it("costs sold, used and expired stock FIFO within the period", () => {
    const at = (d: string) => new Date(`${d}T00:00:00Z`);
    const m = [
      { type: "PURCHASE", qty: 10, date: "2026-12-20", unitCostPhp: 10, totalCostPhp: 100, createdAt: at("2026-12-20") },
      { type: "USE", qty: -2, date: "2026-12-28", unitCostPhp: null, totalCostPhp: null, createdAt: at("2026-12-28") },
      { type: "PURCHASE", qty: 10, date: "2027-01-05", unitCostPhp: 20, totalCostPhp: 200, createdAt: at("2027-01-05") },
      { type: "USE", qty: -5, date: "2027-01-10", unitCostPhp: null, totalCostPhp: null, createdAt: at("2027-01-10") },
      { type: "SALE", qty: -5, date: "2027-01-12", unitCostPhp: null, totalCostPhp: null, createdAt: at("2027-01-12") },
      { type: "EXPIRED", qty: -1, date: "2027-01-20", unitCostPhp: null, totalCostPhp: null, createdAt: at("2027-01-20") },
    ];
    const r = fifoRun(m, 20, "2027-01-31", "2027-01-01");
    expect(r.outByType).toEqual({ USE: 5000, SALE: 7000, EXPIRED: 2000 }); // 5×₱10; 3×₱10 + 2×₱20; 1×₱20
    expect(r.value).toBe(14000); // 7 left at ₱20
    // beginning (8×₱10 = ₱80) + purchases ₱200 − ending ₱140 = ₱140 taken out
    expect(8000 + 20000 - r.value).toBe(5000 + 7000 + 2000);
  });
});
