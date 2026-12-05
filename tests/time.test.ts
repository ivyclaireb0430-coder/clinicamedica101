import { describe, expect, it } from "vitest";
import { addDays, addMonths, formatMonth, monthGrid, startOfMonth, manilaDateString, manilaToUtc, startOfWeek, weekdayOf } from "@/lib/time";

describe("Manila time helpers", () => {
  it("converts Manila wall time to UTC (+8)", () => {
    expect(manilaToUtc("2026-11-02", "09:00").toISOString()).toBe("2026-11-02T01:00:00.000Z");
  });
  it("uses the Manila date, not the UTC date", () => {
    expect(manilaDateString(new Date("2026-11-01T17:30:00Z"))).toBe("2026-11-02");
  });
  it("computes weekdays and week starts", () => {
    expect(weekdayOf("2026-11-02")).toBe(1);
    expect(startOfWeek("2026-11-08")).toBe("2026-11-02");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("moves by months and builds the month grid (Monday start)", () => {
    expect(startOfMonth("2026-12-25")).toBe("2026-12-01");
    expect(addMonths("2026-12-31", 1)).toBe("2027-01-01");
    expect(addMonths("2026-01-31", -1)).toBe("2025-12-01");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-01");
    // Dec 2026 starts on a Tuesday and ends on a Thursday.
    expect(monthGrid("2026-12-15")).toEqual({ from: "2026-11-30", to: "2027-01-04" });
    // Feb 2027 starts on a Monday and ends on a Sunday: exactly 4 weeks.
    expect(monthGrid("2027-02-10")).toEqual({ from: "2027-02-01", to: "2027-03-01" });
    expect(formatMonth("2026-12-05")).toBe("December 2026");
  });
});
