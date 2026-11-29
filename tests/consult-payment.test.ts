import { describe, expect, it } from "vitest";
import { feeSummary, feesFrom, isSettled, normalizeGcashRef, peso } from "@/lib/consult/payment";

describe("konsulta GCash payment", () => {
  it("prices chat ₱500 and video ₱1,000 as a ₱500 add-on", () => {
    expect(feesFrom(500, 1000)).toEqual({ chat: 500, video: 1000, videoAddon: 500 });
    expect(feesFrom(0, 0)).toEqual({ chat: 0, video: 0, videoAddon: 0 });
    expect(feesFrom(800, 500).videoAddon).toBe(0);
    expect(feesFrom(Number.NaN, -5)).toEqual({ chat: 0, video: 0, videoAddon: 0 });
  });

  it("accepts GCash reference numbers with spaces or dashes, never letters", () => {
    expect(normalizeGcashRef("1234 567 890123")).toBe("1234567890123");
    expect(normalizeGcashRef("1234-567-890123")).toBe("1234567890123");
    expect(normalizeGcashRef("abc1234567890")).toBeNull();
    expect(normalizeGcashRef("123")).toBeNull();
  });

  it("treats confirmed, waived and no payment as settled", () => {
    expect(isSettled(null)).toBe(true);
    expect(isSettled({ status: "CONFIRMED" })).toBe(true);
    expect(isSettled({ status: "WAIVED" })).toBe(true);
    expect(isSettled({ status: "PENDING" })).toBe(false);
    expect(isSettled({ status: "UNPAID" })).toBe(false);
  });

  it("tells the AI and the patient the fees", () => {
    expect(peso(1000)).toBe("₱1,000");
    expect(feeSummary(feesFrom(500, 1000))).toBe("₱500 para sa chat konsulta, ₱1,000 kung may video call kay Doc. Bayad sa GCash.");
    expect(feeSummary(feesFrom(0, 0))).toBe("");
  });
});
