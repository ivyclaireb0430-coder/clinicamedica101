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
    expect(checkExpense({ ...ok, grossCentavos: 0 })).toMatch(/higit/);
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
    expect(c.SESSION).toBe("UNSET");
    expect(readSalesVat('{"CONSULTATION":"EXCLUSIVE","PRODUCT":"EXEMPT"}')).toMatchObject({ CONSULTATION: "EXCLUSIVE", PRODUCT: "EXEMPT" });
    expect(readSalesVat("not json").CONSULTATION).toBe("INCLUSIVE");
  });
  it("splits inclusive, adds exclusive, skips exempt, flags unset", () => {
    const r = splitSalesVat(
      [{ group: "ONLINE_KONSULTA", billedPhp: 1120 }, { group: "CONSULTATION", billedPhp: 1000 }, { group: "SENIOR_PWD", billedPhp: 800 }, { group: "SESSION", billedPhp: 5000 }],
      { ...readSalesVat(null), CONSULTATION: "EXCLUSIVE" },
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
