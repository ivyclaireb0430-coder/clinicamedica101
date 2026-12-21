import { db } from "./db";
import { audit } from "./audit";
import { deleteEncryptedFile } from "./files";
import { manilaDateString, todayManila } from "./time";

/** Owner, Dec 21 2026: a patient's chart is deleted on its own after 5 years without coming back. */
export const CHART_RETENTION_YEARS = 5;

/** The latest "YYYY-MM-DD" of the given dates (null when there are none). */
export function latestDate(dates: (string | null | undefined)[]): string | null {
  return dates.filter((d): d is string => Boolean(d)).sort().at(-1) ?? null;
}

/** The same calendar day CHART_RETENTION_YEARS earlier (Feb 29 becomes Feb 28). */
export function retentionCutoff(today: string): string {
  const y = Number(today.slice(0, 4)) - CHART_RETENTION_YEARS;
  const md = today.slice(5) === "02-29" ? "02-28" : today.slice(5);
  return `${y}-${md}`;
}

/** True when the last visit is more than CHART_RETENTION_YEARS before today. */
export function chartExpired(lastVisit: string | null, today: string): boolean {
  return lastVisit !== null && lastVisit < retentionCutoff(today);
}

/**
 * Delete the charts of patients whose last visit (chart entry, attended or upcoming appointment, assessment,
 * treatment session or online konsulta) is more than 5 years ago. Only the chart is deleted; the patient record stays.
 */
export async function runChartRetention(now = new Date()) {
  const today = todayManila(now);
  const cutoff = retentionCutoff(today);
  // Only patients whose newest chart entry is already past the cutoff can qualify.
  const candidates = await db.patient.findMany({
    where: { chartEntries: { some: {} }, NOT: { chartEntries: { some: { date: { gte: cutoff } } } } },
    select: {
      id: true,
      chartEntries: { select: { date: true }, orderBy: { date: "desc" }, take: 1 },
      assessments: { select: { date: true }, orderBy: { date: "desc" }, take: 1 },
      sessions: { select: { date: true }, orderBy: { date: "desc" }, take: 1 },
      consults: { select: { createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 },
      lead: { select: { appointments: { where: { status: { in: ["ATTENDED", "BOOKED", "CONFIRMED"] } }, select: { startAt: true }, orderBy: { startAt: "desc" }, take: 1 } } },
    },
    take: 200,
  });
  let chartsDeleted = 0;
  for (const p of candidates) {
    const last = latestDate([
      p.chartEntries[0]?.date,
      p.assessments[0] && manilaDateString(p.assessments[0].date),
      p.sessions[0]?.date,
      p.consults[0] && manilaDateString(p.consults[0].createdAt),
      p.lead?.appointments[0] && manilaDateString(p.lead.appointments[0].startAt),
    ]);
    if (!chartExpired(last, today)) continue;
    const files = await db.attachment.findMany({ where: { patientId: p.id, chartEntryId: { not: null } }, select: { storageKey: true } });
    const [, entries] = await db.$transaction([
      db.attachment.deleteMany({ where: { patientId: p.id, chartEntryId: { not: null } } }),
      db.chartEntry.deleteMany({ where: { patientId: p.id } }),
    ]);
    for (const f of files) await deleteEncryptedFile(f.storageKey);
    await audit({ action: "DELETE", entity: "ChartEntry", entityId: p.id, detail: `auto-delete: no visit since ${last}; ${entries.count} entries, ${files.length} file(s)` });
    chartsDeleted++;
  }
  return { chartsDeleted };
}
