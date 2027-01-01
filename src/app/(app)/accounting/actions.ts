"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { audit } from "@/lib/audit";
import { todayManila } from "@/lib/time";
import {
  EXPENSE_CATEGORY_KEYS, EXPENSE_METHOD_KEYS, STAFF_LINE_SETTING_KEY, VAT_CLASS_KEYS, VAT_SETTING_KEY, checkExpense, parsePesos, readSalesVat, readStaffLine,
} from "@/lib/accounting";

const text = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" && v.trim() ? v.trim() : null;
};
const back = (qs: string) => redirect(`/accounting?${qs}`);

const schema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pumili ng petsa."),
  category: z.enum(EXPENSE_CATEGORY_KEYS, { message: "Pumili ng category." }),
  description: z.string().trim().min(1, "Ilagay kung para saan.").max(160),
  payee: z.string().trim().min(1, "Ilagay kung kanino binayaran.").max(120),
  payeeTin: z.string().trim().regex(/^[\d-]{9,17}$/, "Ang TIN ay 9 hanggang 14 na numero, hal. 123-456-789-00000.").nullable(),
  invoiceNo: z.string().trim().max(40).nullable(),
  vatClass: z.enum(VAT_CLASS_KEYS),
  ewtRate: z.coerce.number().int().min(1).max(32).nullable(),
  method: z.enum(EXPENSE_METHOD_KEYS, { message: "Pumili kung paano binayaran." }),
  reference: z.string().trim().max(60).nullable(),
  notes: z.string().trim().max(300).nullable(),
});

export async function addExpense(fd: FormData) {
  const user = await requirePermission("accounting:write");
  const month = (text(fd, "date") ?? todayManila()).slice(0, 7);
  const fail = (msg: string): never => back(`tab=expenses&month=${month}&error=${encodeURIComponent(msg)}`);

  const parsed = schema.safeParse({
    date: text(fd, "date"), category: text(fd, "category"), description: text(fd, "description"), payee: text(fd, "payee"),
    payeeTin: text(fd, "payeeTin"), invoiceNo: text(fd, "invoiceNo"), vatClass: text(fd, "vatClass") ?? "NONE",
    ewtRate: text(fd, "ewtRate"), method: text(fd, "method"), reference: text(fd, "reference"), notes: text(fd, "notes"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const d = parsed.data;

  const gross = parsePesos(text(fd, "gross"));
  if (gross === null) return fail("Ilagay ang halaga, hal. 1500 o 1,500.50.");
  const inputVat = d.vatClass === "VATABLE" ? parsePesos(text(fd, "inputVat") ?? "0") : 0;
  if (inputVat === null) return fail("Mali ang input VAT. Numero lang, hal. 160.71.");
  const ewt = parsePesos(text(fd, "ewt") ?? "0");
  if (ewt === null) return fail("Mali ang withholding tax. Numero lang, hal. 250.00.");
  if (ewt > 0 && !d.payeeTin) return fail("Kailangan ang TIN ng binayaran kapag may withholding (para sa BIR 2307).");

  const e = { grossCentavos: gross, inputVatCentavos: inputVat, ewtCentavos: ewt, vatClass: d.vatClass, ewtRate: ewt > 0 ? d.ewtRate : null };
  const problem = checkExpense(e);
  if (problem) return fail(problem);

  const row = await db.expense.create({ data: { ...d, ...e, createdById: user.id } });
  await audit({ userId: user.id, action: "CREATE", entity: "Expense", entityId: row.id, detail: `${d.category} ₱${(gross / 100).toFixed(2)}` });
  back(`tab=expenses&month=${month}&saved=1`);
}

export async function voidExpense(id: string, fd: FormData) {
  const user = await requirePermission("accounting:manage");
  const reason = text(fd, "reason");
  const row = await db.expense.findUniqueOrThrow({ where: { id } });
  const month = row.date.slice(0, 7);
  if (!reason) back(`tab=expenses&month=${month}&error=${encodeURIComponent("Ilagay kung bakit ivo-void.")}`);
  if (!row.voidedAt) {
    await db.expense.update({ where: { id }, data: { voidedAt: new Date(), voidReason: reason!.slice(0, 200) } });
    await audit({ userId: user.id, action: "VOID", entity: "Expense", entityId: id, detail: reason!.slice(0, 200) });
  }
  back(`tab=expenses&month=${month}&saved=void`);
}

/** Which patient fee categories carry VAT (fees are VAT inclusive). */
export async function saveSalesVat(fd: FormData) {
  const user = await requirePermission("accounting:manage");
  const current = readSalesVat((await db.setting.findUnique({ where: { key: VAT_SETTING_KEY } }))?.value);
  const next: Record<string, string> = {};
  for (const k of Object.keys(current)) {
    const v = text(fd, `vat_${k}`);
    next[k] = v === "INCLUSIVE" || v === "EXCLUSIVE" || v === "EXEMPT" ? v : "UNSET";
  }
  const value = JSON.stringify(next);
  await db.setting.upsert({ where: { key: VAT_SETTING_KEY }, create: { key: VAT_SETTING_KEY, value }, update: { value } });
  await audit({ userId: user.id, action: "UPDATE", entity: "Setting", entityId: VAT_SETTING_KEY, detail: value });
  back("tab=tax&saved=vat");
}

/** Where the doctor and nurse daily rates go in the statement of income: cost of service or administrative expenses. */
export async function saveStaffLine(fd: FormData) {
  const user = await requirePermission("accounting:manage");
  const value = readStaffLine(text(fd, "staffLine"));
  await db.setting.upsert({ where: { key: STAFF_LINE_SETTING_KEY }, create: { key: STAFF_LINE_SETTING_KEY, value }, update: { value } });
  await audit({ userId: user.id, action: "UPDATE", entity: "Setting", entityId: STAFF_LINE_SETTING_KEY, detail: value });
  back("tab=tax&saved=staff");
}
