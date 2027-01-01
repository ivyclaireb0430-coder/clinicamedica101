// Patient chart (Owner, Dec 21 2026): each consultation's SOAP, lab results and treatment (with the reseta) are uploaded as JPG, PNG or PDF.

export const CHART_TYPES = ["image/jpeg", "image/png", "application/pdf"] as const;
export const CHART_ACCEPT = CHART_TYPES.join(",");
/**
 * Owner, Dec 21 2026: a chart has three sections. Dec 26 2026: Prescription (the reseta) and the Patient Info Sheet
 * (the paper form the patient fills in; its pictures are always saved as one PDF).
 */
export const CHART_KINDS = { INFO_SHEET: "Patient Info Sheet", SOAP: "SOAP", LAB: "Lab results", TREATMENT: "Treatment", PRESCRIPTION: "Prescription", ONLINE: "Online konsulta" } as const;
export const CHART_ICONS: Record<ChartKind, string> = { INFO_SHEET: "🪪", SOAP: "📋", LAB: "🧪", TREATMENT: "🩺", PRESCRIPTION: "℞", ONLINE: "💻" };
/** Sections whose uploaded pictures (not only camera pictures) are turned into one PDF. */
export const PDF_ONLY_KINDS: readonly ChartKind[] = ["INFO_SHEET"];
/** The form's file field for each section. */
export const chartField = (k: ChartKind) => `files${k}`;
/** The form's camera field for each section: photos taken in the form, saved as one PDF (Owner, Dec 24 2026). */
export const cameraField = (k: ChartKind) => `camera${k}`;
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

// ── Search (Owner, Dec 21 2026): find a chart file by section, date, label, file name, or what the AI read in it ──

export type SearchableFile = { id: string; kind: string; name: string; text: string | null };
export type SearchableEntry<F extends SearchableFile = SearchableFile> = { id: string; date: string; dateLabel: string; label: string | null; files: F[] };

/** Lower case, no accents, single spaces: "Ñ" matches "n", "CBC" matches "cbc". */
export function normalize(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** A short piece of the AI-read text around the first word searched for. */
export function snippet(text: string, q: string, width = 140): string | null {
  const words = normalize(q).split(" ").filter(Boolean);
  const flat = text.replace(/\s+/g, " ").trim();
  const norm = normalize(flat);
  if (norm.length !== flat.length) return null; // can't map positions safely; show nothing rather than a wrong piece
  const at = Math.min(...words.map((w) => norm.indexOf(w)).filter((i) => i >= 0));
  if (!Number.isFinite(at)) return null;
  const start = Math.max(0, at - Math.floor(width / 3));
  return `${start > 0 ? "…" : ""}${flat.slice(start, start + width)}${start + width < flat.length ? "…" : ""}`;
}

/**
 * Keep the entries and files that match: only files of `section` (when given), and every word of `q` must appear in
 * the entry's date or label, or the file's name or AI-read text. Entries with no matching file are left out.
 */
export function searchChart<F extends SearchableFile>(entries: SearchableEntry<F>[], q: string, section?: string | null): SearchableEntry<F>[] {
  const words = normalize(q).split(" ").filter(Boolean);
  return entries
    .map((e) => {
      const entryText = normalize(`${e.date} ${e.dateLabel} ${e.label ?? ""}`);
      const files = e.files.filter((f) => {
        if (section && f.kind !== section) return false;
        if (!words.length) return true;
        const hay = `${entryText} ${normalize(`${f.name} ${f.text ?? ""}`)}`;
        return words.every((w) => hay.includes(w));
      });
      return { ...e, files };
    })
    .filter((e) => e.files.length > 0);
}

export type ChartDay<E extends { date: string; dateLabel: string }> = { date: string; dateLabel: string; entries: E[] };

/**
 * Groups chart entries by visit date (Owner, Dec 28 2026: "kapag binuksan per date ay makikita na lahat ng inupload for
 * that date"). Keeps the order of `entries` (newest date first), so a day with two uploads at different times shows as one.
 */
export function groupChartByDate<E extends { date: string; dateLabel: string }>(entries: E[]): ChartDay<E>[] {
  const days: ChartDay<E>[] = [];
  const byDate = new Map<string, ChartDay<E>>();
  for (const e of entries) {
    let day = byDate.get(e.date);
    if (!day) {
      day = { date: e.date, dateLabel: e.dateLabel, entries: [] };
      byDate.set(e.date, day);
      days.push(day);
    }
    day.entries.push(e);
  }
  return days;
}
