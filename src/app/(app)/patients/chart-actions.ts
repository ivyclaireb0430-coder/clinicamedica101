"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { encrypt, encryptOptional } from "@/lib/crypto";
import { requirePermission } from "@/lib/session";
import { audit } from "@/lib/audit";
import { deleteEncryptedFile, saveEncryptedFile } from "@/lib/files";
import { photosToPdf, MAX_CAMERA_PAGES } from "@/lib/chart-pdf";
import { CHART_KINDS, PDF_ONLY_KINDS, cameraField, chartField, filesFrom, validateChartUpload, type ChartKind } from "@/lib/chart";
import { todayManila } from "@/lib/time";
import { runChartReading } from "@/lib/chart-ai";
import { setSetting } from "@/lib/settings";
import { can } from "@/lib/roles";
import { nextPatientNo } from "@/lib/clinical";
import { z } from "zod";

const text = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" && v.trim() ? v.trim() : null;
};

/** Create or update a chart entry (one consultation) and upload its SOAP, lab results and treatment files. */
export async function saveChartEntry(patientId: string, entryId: string | null, fd: FormData) {
  // Adding a new entry is open to staff too (chart:add); changing an existing one needs clinical access.
  const user = await requirePermission(entryId ? "clinical:write" : "chart:add");
  const isPhoto = (f: File) => f.type === "image/jpeg" || f.type === "image/png";
  // Picked files go up as they are, except pictures in a PDF-only section (Patient Info Sheet), which join the camera pictures.
  const uploads: [ChartKind, File][] = (Object.keys(CHART_KINDS) as ChartKind[]).flatMap((k) =>
    filesFrom(fd, chartField(k)).filter((f) => !(PDF_ONLY_KINDS.includes(k) && isPhoto(f))).map((f) => [k, f] as [ChartKind, File]),
  );
  const back = entryId ? `/patients/${patientId}/chart/${entryId}` : `/patients/${patientId}/chart/new`;
  const date = text(fd, "date");
  const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayManila();
  // Photos taken with the camera (and pictures in a PDF-only section): one PDF per section, one page per photo.
  for (const k of Object.keys(CHART_KINDS) as ChartKind[]) {
    const photos = [
      ...filesFrom(fd, cameraField(k)),
      ...(PDF_ONLY_KINDS.includes(k) ? filesFrom(fd, chartField(k)) : []),
    ].filter(isPhoto);
    for (const f of photos) {
      const err = validateChartUpload(f);
      if (err) redirect(`${back}?error=${encodeURIComponent(`${f.name}: ${err}`)}`);
    }
    if (!photos.length) continue;
    if (photos.length > MAX_CAMERA_PAGES) redirect(`${back}?error=${encodeURIComponent(`Hanggang ${MAX_CAMERA_PAGES} pahina lang bawat section.`)}`);
    let pdf: Buffer | null = null;
    try {
      pdf = await photosToPdf(await Promise.all(photos.map(async (f) => ({ bytes: new Uint8Array(await f.arrayBuffer()), mimeType: f.type }))), `${CHART_KINDS[k]} ${day}`);
    } catch {
      pdf = null;
    }
    if (!pdf) redirect(`${back}?error=${encodeURIComponent("Hindi magawang PDF ang picture. Subukan ulit.")}`);
    uploads.push([k, new File([new Uint8Array(pdf)], `${CHART_KINDS[k].replace(/\s+/g, "-")}-${day}-camera.pdf`, { type: "application/pdf" })]);
  }
  // Check every file before saving anything, so a wrong file doesn't leave half an entry.
  for (const [, f] of uploads) {
    const err = validateChartUpload(f);
    if (err) redirect(`${back}?error=${encodeURIComponent(`${f.name}: ${err}`)}`);
  }
  if (!entryId && uploads.length === 0) redirect(`${back}?error=${encodeURIComponent("Mag-upload ng kahit isang file (info sheet, SOAP, lab results, treatment o prescription).")}`);

  const data = {
    date: day,
    appointmentId: text(fd, "appointmentId"),
    noteEnc: encryptOptional(text(fd, "note")?.slice(0, 300)),
  };
  const entry = entryId
    ? await db.chartEntry.update({ where: { id: entryId, patientId }, data })
    : await db.chartEntry.create({ data: { ...data, patientId, authorId: user.id } });

  for (const [kind, file] of uploads) {
    const key = await saveEncryptedFile(Buffer.from(await file.arrayBuffer()));
    await db.attachment.create({
      data: { patientId, chartEntryId: entry.id, kind, filenameEnc: encrypt(file.name), mimeType: file.type, size: file.size, storageKey: key, uploadedById: user.id },
    });
  }
  await audit({ userId: user.id, action: entryId ? "UPDATE" : "CREATE", entity: "ChartEntry", entityId: entry.id, detail: `${uploads.length} file(s)` });
  // Let the AI read the new files in the background (when turned on), so they are searchable soon. The cron catches up on any left.
  if (uploads.length) runChartReading(uploads.length).catch(() => undefined);
  redirect(can(user.role, "clinical:read") ? `/patients/${patientId}?tab=chart&saved=1&day=${day}#day-${day}` : `/patients/${patientId}?chartAdded=${uploads.length}`);
}

/** Remove one wrongly uploaded file from a chart entry. */
export async function deleteChartFile(patientId: string, entryId: string, attachmentId: string) {
  const user = await requirePermission("clinical:write");
  const a = await db.attachment.findFirst({ where: { id: attachmentId, patientId, chartEntryId: entryId } });
  if (a) {
    await db.attachment.delete({ where: { id: a.id } });
    await deleteEncryptedFile(a.storageKey);
    await audit({ userId: user.id, action: "DELETE", entity: "Attachment", entityId: a.id, detail: "chart file" });
  }
  redirect(`/patients/${patientId}/chart/${entryId}?saved=1`);
}

/** Delete a whole chart entry and its files (e.g. uploaded to the wrong patient). Needs the typed word "BURAHIN". */
export async function deleteChartEntry(patientId: string, entryId: string, fd: FormData) {
  const user = await requirePermission("clinical:write");
  if (text(fd, "confirm")?.toUpperCase() !== "BURAHIN") {
    redirect(`/patients/${patientId}/chart/${entryId}?error=${encodeURIComponent('I-type ang "BURAHIN" para burahin ang buong entry.')}`);
  }
  const entry = await db.chartEntry.findFirst({ where: { id: entryId, patientId }, include: { attachments: true } });
  if (entry) {
    await db.$transaction([db.attachment.deleteMany({ where: { chartEntryId: entry.id } }), db.chartEntry.delete({ where: { id: entry.id } })]);
    for (const a of entry.attachments) await deleteEncryptedFile(a.storageKey);
    await audit({ userId: user.id, action: "DELETE", entity: "ChartEntry", entityId: entry.id, detail: `${entry.attachments.length} file(s)` });
  }
  redirect(`/patients/${patientId}?tab=chart&deleted=1`);
}

/**
 * Owner, Dec 21 2026: erase a patient's whole chart (all entries and files), e.g. a patient who never came back.
 * Needs the typed word "BURAHIN". The patient record, billing and other tabs stay.
 */
export async function deleteWholeChart(patientId: string, fd: FormData) {
  const user = await requirePermission("clinical:write");
  if (text(fd, "confirm")?.toUpperCase() !== "BURAHIN") {
    redirect(`/patients/${patientId}?tab=chart&error=${encodeURIComponent('I-type ang "BURAHIN" para burahin ang buong chart.')}`);
  }
  const files = await db.attachment.findMany({ where: { patientId, chartEntryId: { not: null } }, select: { storageKey: true } });
  const [, entries] = await db.$transaction([
    db.attachment.deleteMany({ where: { patientId, chartEntryId: { not: null } } }),
    db.chartEntry.deleteMany({ where: { patientId } }),
  ]);
  for (const f of files) await deleteEncryptedFile(f.storageKey);
  await audit({ userId: user.id, action: "DELETE", entity: "ChartEntry", entityId: patientId, detail: `whole chart: ${entries.count} entries, ${files.length} file(s)` });
  redirect(`/patients/${patientId}?tab=chart&deleted=all`);
}

/** Let the AI read a file again (it failed, or the first read was cut off). */
export async function rereadChartFile(patientId: string, entryId: string, attachmentId: string) {
  const user = await requirePermission("clinical:write");
  await db.attachment.updateMany({ where: { id: attachmentId, patientId, chartEntryId: entryId }, data: { textStatus: null, textEnc: null } });
  await audit({ userId: user.id, action: "UPDATE", entity: "Attachment", entityId: attachmentId, detail: "chart: AI read again" });
  runChartReading(1).catch(() => undefined);
  redirect(`/patients/${patientId}/chart/${entryId}?saved=1`);
}

/**
 * Owner, Dec 21 2026: turn on or off the AI that reads chart files for search. Turning it on sends patient chart
 * files to Anthropic, so the owner confirms the patients' consent covers it.
 */
export async function setChartAiRead(patientId: string, fd: FormData) {
  const user = await requirePermission("settings:manage");
  const on = fd.get("on") === "1";
  if (on && fd.get("consent") !== "on") {
    redirect(`/patients/${patientId}?tab=chart&error=${encodeURIComponent("I-check muna ang kahon tungkol sa privacy bago i-on ang AI.")}`);
  }
  await setSetting("chartAiRead", on ? "1" : "0");
  await audit({ userId: user.id, action: "UPDATE", entity: "Setting", entityId: "chartAiRead", detail: on ? "AI reads chart files: ON (privacy confirmed)" : "AI reads chart files: OFF" });
  if (on) runChartReading(5).catch(() => undefined);
  redirect(`/patients/${patientId}?tab=chart&saved=1`);
}

/**
 * Owner, Dec 21 2026: add a patient by hand (e.g. a walk-in or an old paper chart), then go straight to uploading
 * their chart. Doctor and staff. Warns first when a patient with the same name (and birthday, if given) exists.
 */
export async function createPatientForChart(fd: FormData) {
  const user = await requirePermission("chart:add");
  const parsed = z
    .object({
      firstName: z.string().trim().min(1).max(80),
      lastName: z.string().trim().max(80).nullable(),
      birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
      sex: z.enum(["FEMALE", "MALE", "OTHER", "UNDISCLOSED"]).nullable(),
      mobile: z.string().max(30).nullable(),
      address: z.string().max(300).nullable(),
    })
    .safeParse(Object.fromEntries(["firstName", "lastName", "birthDate", "sex", "mobile", "address"].map((k) => [k, text(fd, k)])));
  const back = (q: string) => redirect(`/patients/new?${q}`);
  if (!parsed.success) back(`error=${encodeURIComponent("Ilagay ang pangalan ng pasyente.")}`);
  const d = parsed.data!;
  if (fd.get("force") !== "1") {
    const same = await db.patient.findFirst({
      where: {
        firstName: { equals: d.firstName, mode: "insensitive" },
        ...(d.lastName ? { lastName: { equals: d.lastName, mode: "insensitive" } } : {}),
        ...(d.birthDate ? { OR: [{ birthDate: d.birthDate }, { birthDate: null }] } : {}),
      },
    });
    if (same) {
      const keep = new URLSearchParams(Object.entries(d).filter(([, v]) => v) as [string, string][]);
      back(`${keep}&dup=${same.id}`);
    }
  }
  let patient = null;
  for (let attempt = 0; attempt < 3 && !patient; attempt++) {
    try {
      patient = await db.patient.create({
        data: { ...d, patientNo: await nextPatientNo(), privacyConsent: fd.get("privacyConsent") === "on", consentAt: fd.get("privacyConsent") === "on" ? new Date() : null },
      });
    } catch (err) {
      if (attempt === 2 || !String(err).includes("Unique constraint")) throw err;
    }
  }
  await audit({ userId: user.id, action: "CREATE", entity: "Patient", entityId: patient!.id, detail: "added by hand for the chart" });
  redirect(`/patients/${patient!.id}/chart/new`);
}
