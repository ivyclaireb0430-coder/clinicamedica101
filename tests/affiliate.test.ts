import { describe, expect, it } from "vitest";
import { affiliateTotals, commissionPhp } from "@/lib/affiliate";

describe("konsulta affiliate commission", () => {
  it("is a percent of the paid amount, rounded to the peso", () => {
    expect(commissionPhp(500, 10)).toBe(50);
    expect(commissionPhp(1000, 10)).toBe(100);
    expect(commissionPhp(1255, 10)).toBe(126);
    expect(commissionPhp(1000, null)).toBe(0);
    expect(commissionPhp(1000, 0)).toBe(0);
  });

  it("counts a chat + video konsulta once, and limits to the month it was paid", () => {
    const dec = new Date("2026-12-05T02:00:00Z");
    const nov = new Date("2026-11-20T02:00:00Z");
    const rows = [
      { sessionId: "s1", campaignId: "akass", amountPhp: 500, paidAt: dec },
      { sessionId: "s1", campaignId: "akass", amountPhp: 500, paidAt: dec },
      { sessionId: "s2", campaignId: "akass", amountPhp: 500, paidAt: nov },
      { sessionId: "s3", campaignId: "reel", amountPhp: 500, paidAt: dec },
    ];
    const pct = new Map([["akass", 10], ["reel", null]]);
    const all = affiliateTotals(rows, pct);
    expect(all.get("akass")).toEqual({ count: 2, php: 1500, commission: 150 });
    expect(all.get("reel")).toEqual({ count: 1, php: 500, commission: 0 });
    const month = affiliateTotals(rows, pct, { from: new Date("2026-11-30T16:00:00Z"), to: new Date("2026-12-31T16:00:00Z") });
    expect(month.get("akass")).toEqual({ count: 1, php: 1000, commission: 100 });
  });
});
