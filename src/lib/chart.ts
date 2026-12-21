// Patient chart (Owner, Dec 21 2026): Doc's chart notes and reseta for each consultation are uploaded as JPG, PNG or PDF.

export const CHART_TYPES = ["image/jpeg", "image/png", "application/pdf"] as const;
export const CHART_ACCEPT = CHART_TYPES.join(",");
export const CHART_KINDS = { CHART: "Chart notes", RESETA: "Reseta" } as const;
export type ChartKind = keyof typeof CHART_KINDS;

/** Only JPG, PNG or PDF, up to 10 MB each (same limit as other patient files). */
export function validateChartUpload(file: { size: number; type: string; name?: string }): string | null {
  if (file.size === 0) return "Walang laman ang file";
  if (file.size > 10 * 1024 * 1024) return "Lampas 10 MB ang file";
  if (!(CHART_TYPES as readonly string[]).includes(file.type)) return "JPG, PNG o PDF lang ang puwede";
  return null;
}

/** The files a form sent under one field name (empty file inputs send a 0-byte file, which is skipped). */
export function filesFrom(fd: FormData, field: string): File[] {
  return fd.getAll(field).filter((f): f is File => typeof f === "object" && f !== null && "size" in f && (f as File).size > 0);
}
