import { describe, expect, it } from "vitest";
import { validateChartUpload, filesFrom } from "@/lib/chart";

describe("patient chart uploads", () => {
  it("accepts JPG, PNG and PDF only", () => {
    expect(validateChartUpload({ size: 1000, type: "image/jpeg" })).toBeNull();
    expect(validateChartUpload({ size: 1000, type: "image/png" })).toBeNull();
    expect(validateChartUpload({ size: 1000, type: "application/pdf" })).toBeNull();
    expect(validateChartUpload({ size: 1000, type: "image/heic" })).toMatch(/JPG, PNG o PDF/);
    expect(validateChartUpload({ size: 1000, type: "application/msword" })).toMatch(/JPG, PNG o PDF/);
  });
  it("rejects empty and oversized files", () => {
    expect(validateChartUpload({ size: 0, type: "image/png" })).not.toBeNull();
    expect(validateChartUpload({ size: 11 * 1024 * 1024, type: "image/png" })).toMatch(/10 MB/);
  });
  it("skips empty file inputs", () => {
    const fd = new FormData();
    fd.append("chartFiles", new File([], ""));
    fd.append("chartFiles", new File(["x"], "a.png", { type: "image/png" }));
    expect(filesFrom(fd, "chartFiles").map((f) => f.name)).toEqual(["a.png"]);
  });
});

import { chartExpired, latestDate } from "@/lib/chart-retention";

describe("chart auto-delete after 5 years", () => {
  it("uses the latest visit", () => {
    expect(latestDate(["2020-01-05", null, "2023-06-01", undefined, "2019-12-31"])).toBe("2023-06-01");
    expect(latestDate([null])).toBeNull();
  });
  it("deletes only after more than 5 years", () => {
    expect(chartExpired("2021-12-20", "2026-12-21")).toBe(true);
    expect(chartExpired("2021-12-21", "2026-12-21")).toBe(false);
    expect(chartExpired("2024-01-01", "2026-12-21")).toBe(false);
    expect(chartExpired(null, "2026-12-21")).toBe(false);
  });
});
