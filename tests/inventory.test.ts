import { describe, expect, it } from "vitest";
import { expiringLots, lotsRemaining, onHand, stockStatus, summarizePurchases } from "@/lib/inventory";
import { CHARGE_CATEGORY_KEYS } from "@/lib/billing";
import { can } from "@/lib/roles";

const voided = new Date();

describe("stock on hand", () => {
  it("adds deliveries and subtracts use, sales and write-offs, ignoring voided rows", () => {
    const m = [
      { type: "PURCHASE", qty: 20, date: "2027-01-02" },
      { type: "USE", qty: -3, date: "2027-01-03" },
      { type: "SALE", qty: -2, date: "2027-01-03" },
      { type: "EXPIRED", qty: -1, date: "2027-01-04" },
      { type: "ADJUST", qty: -1, date: "2027-01-05" },
      { type: "SALE", qty: -5, date: "2027-01-05", voidedAt: voided },
    ];
    expect(onHand(m)).toBe(13);
  });
  it("flags out of stock and low stock at the reorder level", () => {
    expect(stockStatus(0, 5)).toBe("OUT");
    expect(stockStatus(-1, 5)).toBe("OUT");
    expect(stockStatus(5, 5)).toBe("LOW");
    expect(stockStatus(6, 5)).toBe("OK");
  });
});

describe("lots and expiry", () => {
  const m = [
    { id: "a", type: "PURCHASE", qty: 10, date: "2027-01-01", expiresOn: "2027-06-30" },
    { id: "b", type: "PURCHASE", qty: 10, date: "2027-01-10", expiresOn: "2027-02-15" },
    { id: "c", type: "PURCHASE", qty: 5, date: "2027-01-10", expiresOn: null },
    { id: "x", type: "PURCHASE", qty: 50, date: "2027-01-10", expiresOn: "2027-01-20", voidedAt: voided },
    { id: "u", type: "USE", qty: -12, date: "2027-01-12" },
  ];
  it("uses the lot that expires first, then the next, and no-expiry lots last", () => {
    expect(lotsRemaining(m).map((l) => [l.movementId, l.remaining])).toEqual([["a", 8], ["c", 5]]);
  });
  it("lists lots expiring within 60 days, marking expired ones", () => {
    const lots = lotsRemaining([{ id: "a", type: "PURCHASE", qty: 4, date: "2026-12-01", expiresOn: "2026-12-31" }, ...m.slice(1, 3)]);
    const soon = expiringLots(lots, "2027-01-01");
    expect(soon.map((l) => [l.movementId, l.expired])).toEqual([["a", true], ["b", false]]);
    expect(expiringLots(lots, "2027-01-01", 10).map((l) => l.movementId)).toEqual(["a"]);
  });
});

describe("purchases for accounting", () => {
  const rows = [
    { type: "PURCHASE", date: "2027-01-01", totalCostPhp: 1000, item: { kind: "MEDICINE" } },
    { type: "PURCHASE", date: "2027-01-31", totalCostPhp: 500, item: { kind: "SUPPLY" } },
    { type: "PURCHASE", date: "2027-01-15", totalCostPhp: 300, item: { kind: "PRODUCT" } },
    { type: "PURCHASE", date: "2027-01-15", totalCostPhp: 9999, item: { kind: "PRODUCT" }, voidedAt: voided },
    { type: "PURCHASE", date: "2027-02-01", totalCostPhp: 700, item: { kind: "MEDICINE" } },
    { type: "ADJUST", date: "2027-01-10", totalCostPhp: null, item: { kind: "MEDICINE" } },
  ];
  it("sums whole pesos with both dates inclusive, skipping voided rows, split by kind", () => {
    expect(summarizePurchases(rows, "2027-01-01", "2027-01-31")).toEqual({ total: 1800, byKind: { MEDICINE: 1000, SUPPLY: 500, PRODUCT: 300 } });
  });
});

describe("inventory permissions and billing", () => {
  it("lets staff record use and sales but only owner/doctor manage costs and counts", () => {
    for (const r of ["OWNER", "DOCTOR", "FRONT_DESK", "NURSE"]) {
      expect(can(r, "inventory:read")).toBe(true);
      expect(can(r, "inventory:write")).toBe(true);
    }
    expect(can("OWNER", "inventory:manage")).toBe(true);
    expect(can("DOCTOR", "inventory:manage")).toBe(true);
    expect(can("FRONT_DESK", "inventory:manage")).toBe(false);
    expect(can("NURSE", "inventory:manage")).toBe(false);
  });
  it("has a PRODUCT charge category for items sold from inventory", () => {
    expect(CHARGE_CATEGORY_KEYS).toContain("PRODUCT");
  });
});
