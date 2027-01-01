import { describe, expect, it } from "vitest";
import { consultMatches, type ChartConsult } from "@/lib/consult/chart";

const c: ChartConsult = {
  id: "c1", date: "2026-12-30", channel: "MESSENGER", status: "SENT",
  note: "Magandang araw po. Uminom po ng gamot bago matulog.", needsVisit: false, videoAt: null,
  rx: [{ drug: "Magnesium glycinate", form: "200 mg cap", sig: "1 cap at bedtime", qty: "30" }],
  files: [{ id: "f1", name: "lab-cbc.jpg", mimeType: "image/jpeg", byDoctor: false }],
};

describe("online konsulta in the chart search", () => {
  it("finds a konsulta by Doc's answer, the e-reseta, a file name or the date", () => {
    expect(consultMatches(c, "Wed, Dec 30, 2026", "")).toBe(true);
    expect(consultMatches(c, "Wed, Dec 30, 2026", "magnesium")).toBe(true);
    expect(consultMatches(c, "Wed, Dec 30, 2026", "matulog")).toBe(true);
    expect(consultMatches(c, "Wed, Dec 30, 2026", "cbc")).toBe(true);
    expect(consultMatches(c, "Wed, Dec 30, 2026", "dec 30")).toBe(true);
    expect(consultMatches(c, "Wed, Dec 30, 2026", "online konsulta")).toBe(true);
    expect(consultMatches(c, "Wed, Dec 30, 2026", "metformin")).toBe(false);
  });
});
