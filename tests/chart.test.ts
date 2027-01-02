import { describe, expect, it } from "vitest";
import { validateChartUpload, filesFrom } from "@/lib/chart";

describe("patient chart uploads", () => {
  it("accepts JPG, PNG and PDF only", () => {
    expect(validateChartUpload({ size: 1000, type: "image/jpeg" })).toBeNull();
    expect(validateChartUpload({ size: 1000, type: "image/png" })).toBeNull();
    expect(validateChartUpload({ size: 1000, type: "application/pdf" })).toBeNull();
    expect(validateChartUpload({ size: 1000, type: "image/heic" })).toMatch(/JPG, PNG or PDF/);
    expect(validateChartUpload({ size: 1000, type: "application/msword" })).toMatch(/JPG, PNG or PDF/);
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

import { groupChartByDate, searchChart, snippet, normalize, type SearchableEntry } from "@/lib/chart";

describe("chart search", () => {
  const entries: SearchableEntry[] = [
    { id: "e1", date: "2026-12-22", dateLabel: "Tue, Dec 22, 2026", label: "Unang konsulta", files: [
      { id: "f1", kind: "SOAP", name: "soap.jpg", text: "S: hirap matulog x 3 wks\nO: BP 120/80" },
      { id: "f2", kind: "LAB", name: "lab.png", text: "CBC normal. FBS 92 mg/dL" },
      { id: "f3", kind: "TREATMENT", name: "reseta.pdf", text: "Magnesium glycinate 200 mg" },
    ] },
    { id: "e2", date: "2026-11-20", dateLabel: "Fri, Nov 20, 2026", label: "Follow-up", files: [
      { id: "f4", kind: "SOAP", name: "notes.jpg", text: null },
    ] },
  ];
  it("filters by section", () => {
    expect(searchChart(entries, "", "LAB").flatMap((e) => e.files.map((f) => f.id))).toEqual(["f2"]);
    expect(searchChart(entries, "", "SOAP").flatMap((e) => e.files.map((f) => f.id))).toEqual(["f1", "f4"]);
  });
  it("finds words in what the AI read, any case, all words", () => {
    expect(searchChart(entries, "fbs", null).flatMap((e) => e.files.map((f) => f.id))).toEqual(["f2"]);
    expect(searchChart(entries, "magnesium 200", null).flatMap((e) => e.files.map((f) => f.id))).toEqual(["f3"]);
    expect(searchChart(entries, "magnesium cbc", null)).toEqual([]);
  });
  it("finds by date, label and file name", () => {
    expect(searchChart(entries, "nov", null).map((e) => e.id)).toEqual(["e2"]);
    expect(searchChart(entries, "follow-up", "SOAP").map((e) => e.id)).toEqual(["e2"]);
    expect(searchChart(entries, "reseta", null).flatMap((e) => e.files.map((f) => f.id))).toEqual(["f3"]);
  });
  it("ignores accents and shows a snippet", () => {
    expect(normalize("Niño  BP")).toBe("nino bp");
    expect(snippet("S: hirap matulog x 3 wks\nO: BP 120/80", "bp")).toContain("BP 120/80");
  });
});

import { PDFDocument } from "pdf-lib";
import { photosToPdf } from "@/lib/chart-pdf";

describe("chart per date", () => {
  it("puts every upload of the same date together, newest date first", () => {
    const e = (id: string, date: string) => ({ id, date, dateLabel: date });
    const days = groupChartByDate([e("a", "2026-12-28"), e("b", "2026-12-28"), e("c", "2026-12-20"), e("d", "2026-12-28")]);
    expect(days.map((d) => [d.date, d.entries.map((x) => x.id)])).toEqual([["2026-12-28", ["a", "b", "d"]], ["2026-12-20", ["c"]]]);
  });
});

describe("camera photos to PDF", () => {
  // 1x1 white PNG
  const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=", "base64"));
  it("makes one page per photo", async () => {
    const out = await photosToPdf([{ bytes: png, mimeType: "image/png" }, { bytes: png, mimeType: "image/png" }], "SOAP 2026-12-24");
    expect(out.subarray(0, 4).toString()).toBe("%PDF");
    const doc = await PDFDocument.load(out);
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getTitle()).toBe("SOAP 2026-12-24");
  });
});
