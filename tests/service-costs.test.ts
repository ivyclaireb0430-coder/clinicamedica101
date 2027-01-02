import { describe, expect, it } from "vitest";
import { directCost, matchService, netOfVat } from "@/lib/service-costs";
import { fifoNextUnitCost } from "@/lib/accounting-cogs";
import { readSalesVat } from "@/lib/accounting";

describe("direct cost per service", () => {
  const services = [
    { id: "iv", matchText: "IV drip" },
    { id: "ivg", matchText: "IV drip glutathione" },
    { id: "vs", matchText: "vector scan" },
  ];
  it("matches a charge to the most specific service", () => {
    expect(matchService("IV Drip Glutathione (session 2)", services)?.id).toBe("ivg");
    expect(matchService("iv drip - vitamin C", services)?.id).toBe("iv");
    expect(matchService("Vector Scan promo", services)?.id).toBe("vs");
    expect(matchService("Initial consultation", services)).toBeNull();
  });
  it("adds up supplies at unit cost", () => {
    expect(directCost([{ qty: 1, unitCost: 45000 }, { qty: 0.5, unitCost: 120000 }, { qty: 2, unitCost: 1250 }])).toBe(107500);
  });
  it("prices a supply at the oldest stock left (FIFO)", () => {
    const at = (d: string) => new Date(`${d}T00:00:00Z`);
    const m = [
      { type: "PURCHASE", qty: 2, date: "2027-01-01", unitCostPhp: 100, totalCostPhp: 200, createdAt: at("2027-01-01") },
      { type: "PURCHASE", qty: 5, date: "2027-01-05", unitCostPhp: 120, totalCostPhp: 600, createdAt: at("2027-01-05") },
      { type: "USE", qty: -2, date: "2027-01-06", unitCostPhp: null, totalCostPhp: null, createdAt: at("2027-01-06") },
    ];
    expect(fifoNextUnitCost(m, 130, "2027-01-03")).toBe(10000);
    expect(fifoNextUnitCost(m, 130, "2027-01-31")).toBe(12000);
    expect(fifoNextUnitCost([], 130, "2027-01-31")).toBe(13000);
  });
  it("takes VAT out of the billed price", () => {
    expect(netOfVat(1120, "SESSION", readSalesVat(null))).toBe(100000);
    expect(netOfVat(800, "SENIOR_PWD", readSalesVat(null))).toBe(80000);
  });
});

import { priceOptions } from "@/lib/service-costs";
import { salesGroupOf } from "@/lib/accounting";

describe("clinic price list", () => {
  it("lists the senior/PWD price as its own VAT-exempt entry, and a promo for everyone once", () => {
    const opts = priceOptions([
      { name: "UBI + Ozone", pricePhp: null, seniorPricePhp: 6000 },
      { name: "Vector Scan", pricePhp: 3000, seniorPricePhp: null },
    ]);
    expect(opts).toEqual([{ value: "UBI + Ozone (Senior/PWD)", pricePhp: 6000 }, { value: "Vector Scan", pricePhp: 3000 }]);
    expect(salesGroupOf({ category: "SESSION", description: "Treatment session – UBI + Ozone (Senior/PWD)" })).toBe("SENIOR_PWD");
    expect(salesGroupOf({ category: "SESSION", description: "Vector Scan" })).toBe("SESSION");
  });
});
