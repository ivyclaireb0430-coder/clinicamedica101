import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { convertLeadToPatient } from "@/lib/clinical";
import { decrypt, decryptOptional } from "@/lib/crypto";
import { normalize } from "@/lib/chart";
import { todayManila } from "@/lib/time";
import { readPrescription, type RxLine } from "@/lib/consult/store";

/**
 * Online konsulta patients get a patient chart too (Owner, Jan 1 2027: "gawan din ng chart section ung mga online
 * consult"). The patient record is made from the konsulta's lead, the first time Doc answers or when Doc taps
 * "Gumawa ng chart", and every konsulta of that lead is linked to it, so the answers and e-reseta show in the chart by date.
 * Returns the patient's id, or null when the konsulta has no lead to make a record from.
 */
export async function ensureConsultChart(sessionId: string, userId: string | null): Promise<string | null> {
  const s = await db.consultSession.findUnique({ where: { id: sessionId }, select: { id: true, patientId: true, leadId: true, birthDate: true, sex: true } });
  if (!s) return null;
  let patientId = s.patientId;
  if (!patientId && s.leadId) {
    const patient = await convertLeadToPatient(s.leadId, userId);
    patientId = patient.id;
    // The konsulta form asks for the birthday and sex; the lead doesn't have them.
    const fill = { ...(!patient.birthDate && s.birthDate ? { birthDate: s.birthDate } : {}), ...(!patient.sex && s.sex ? { sex: s.sex } : {}) };
    if (Object.keys(fill).length) await db.patient.update({ where: { id: patient.id }, data: fill });
  }
  if (!patientId) return null;
  const linked = await db.consultSession.updateMany({
    where: { patientId: null, OR: [{ id: s.id }, ...(s.leadId ? [{ leadId: s.leadId }] : [])] },
    data: { patientId },
  });
  if (linked.count) await audit({ userId, action: "UPDATE", entity: "ConsultSession", entityId: s.id, detail: `linked ${linked.count} online konsulta to the patient chart` });
  return patientId;
}

export type ChartConsult = {
  id: string;
  date: string; // "YYYY-MM-DD", Manila, the day Doc answered
  channel: string;
  status: string;
  note: string | null; // Doc's answer to the patient
  rx: RxLine[];
  needsVisit: boolean;
  videoAt: Date | null;
  files: { id: string; name: string; mimeType: string; byDoctor: boolean }[];
};

/** The patient's answered online konsulta, newest first, for the chart (optionally one day only). */
export async function chartConsults(patientId: string, date?: string): Promise<ChartConsult[]> {
  const rows = await db.consultSession.findMany({
    where: { patientId, status: { in: ["SENT", "CLOSED"] }, sentAt: { not: null } },
    orderBy: { sentAt: "desc" },
    select: {
      id: true, channel: true, status: true, sentAt: true, doctorNoteEnc: true, prescriptionEnc: true, needsVisit: true, videoAt: true, videoStatus: true,
      files: { orderBy: { createdAt: "asc" }, select: { id: true, filenameEnc: true, mimeType: true, byDoctor: true } },
    },
  });
  return rows
    .map((r) => ({
      id: r.id,
      date: todayManila(r.sentAt!),
      channel: r.channel,
      status: r.status,
      note: decryptOptional(r.doctorNoteEnc),
      rx: readPrescription(r),
      needsVisit: r.needsVisit,
      videoAt: r.videoStatus === "CONFIRMED" ? r.videoAt : null,
      files: r.files.map((f) => ({ id: f.id, name: decrypt(f.filenameEnc), mimeType: f.mimeType, byDoctor: f.byDoctor })),
    }))
    .filter((c) => !date || c.date === date);
}

/** Search in a konsulta: Doc's answer, the e-reseta and the file names (same word rules as the chart search). */
export function consultMatches(c: ChartConsult, dateLabel: string, q: string): boolean {
  const words = normalize(q).split(" ").filter(Boolean);
  if (!words.length) return true;
  const hay = normalize(`${c.date} ${dateLabel} online konsulta ${c.note ?? ""} ${c.rx.map((l) => `${l.drug} ${l.brand ?? ""} ${l.form} ${l.sig}`).join(" ")} ${c.files.map((f) => f.name).join(" ")}`);
  return words.every((w) => hay.includes(w));
}
