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
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date."),
  category: z.enum(EXPENSE_CATEGORY_KEYS, { message: "Choose a category." }),
  description: z.string().trim().min(1, "Enter what it was for.").max(160),
  payee: z.string().trim().min(1, "Enter who was paid.").max(120),
  payeeTin: z.string().trim().regex(/^[\d-]{9,17}$/, "A TIN has 9 to 14 digits, e.g. 123-456-789-00000.").nullable(),
  invoiceNo: z.string().trim().max(40).nullable(),
  vatClass: z.enum(VAT_CLASS_KEYS),
  ewtRate: z.coerce.number().int().min(1).max(32).nullable(),
  method: z.enum(EXPENSE_METHOD_KEYS, { message: "Choose how it was paid." }),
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
  if (gross === null) return fail("Enter the amount, e.g. 1500 or 1,500.50.");
  const inputVat = d.vatClass === "VATABLE" ? parsePesos(text(fd, "inputVat") ?? "0") : 0;
  if (inputVat === null) return fail("Input VAT is not valid. Numbers only, e.g. 160.71.");
  const ewt = parsePesos(text(fd, "ewt") ?? "0");
  if (ewt === null) return fail("Withholding tax is not valid. Numbers only, e.g. 250.00.");
  if (ewt > 0 && !d.payeeTin) return fail("The payee TIN is required when there is withholding (for BIR 2307).");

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
  if (!reason) back(`tab=expenses&month=${month}&error=${encodeURIComponent("Enter why it is being voided.")}`);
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

// ── Direct cost per service ──

const svcBack = (qs = "") => redirect(`/accounting?tab=services${qs}`);

export async function saveService(id: string | null, fd: FormData) {
  const user = await requirePermission("accounting:manage");
  const parsed = z
    .object({
      name: z.string().trim().min(1, "Enter the service name.").max(100),
      matchText: z.string().trim().max(100).nullable(),
      pricePhp: z.coerce.number().int("Prices must be whole pesos.").min(0).max(10_000_000).nullable(),
      seniorPricePhp: z.coerce.number().int("Prices must be whole pesos.").min(0).max(10_000_000).nullable(),
      notes: z.string().trim().max(300).nullable(),
      active: z.boolean(),
    })
    .safeParse({ name: text(fd, "name"), matchText: text(fd, "matchText"), pricePhp: text(fd, "pricePhp"), seniorPricePhp: text(fd, "seniorPricePhp"), notes: text(fd, "notes"), active: fd.get("active") !== "0" });
  if (!parsed.success) return svcBack(`&error=${encodeURIComponent(parsed.error.issues[0].message)}`);
  const data = { ...parsed.data, matchText: parsed.data.matchText ?? parsed.data.name };
  try {
    const row = id ? await db.serviceCost.update({ where: { id }, data }) : await db.serviceCost.create({ data });
    await audit({ userId: user.id, action: id ? "UPDATE" : "CREATE", entity: "ServiceCost", entityId: row.id, detail: row.name });
    svcBack(`&saved=1&open=${row.id}`);
  } catch (err) {
    if (err instanceof Error && err.message.includes("Unique constraint")) return svcBack(`&error=${encodeURIComponent("A service with that name already exists.")}`);
    throw err;
  }
}

export async function deleteService(id: string) {
  const user = await requirePermission("accounting:manage");
  const row = await db.serviceCost.delete({ where: { id } });
  await audit({ userId: user.id, action: "DELETE", entity: "ServiceCost", entityId: id, detail: row.name });
  svcBack("&saved=1");
}

export async function setSupply(serviceId: string, fd: FormData) {
  const user = await requirePermission("accounting:manage");
  const itemId = text(fd, "itemId");
  const qty = Number((text(fd, "qty") ?? "").replace(",", "."));
  if (!itemId) return svcBack(`&open=${serviceId}&error=${encodeURIComponent("Choose a supply or medicine.")}`);
  if (!Number.isFinite(qty) || qty <= 0 || qty > 100000) return svcBack(`&open=${serviceId}&error=${encodeURIComponent("Enter how many are used, e.g. 1 or 0.5.")}`);
  await db.serviceSupply.upsert({ where: { serviceId_itemId: { serviceId, itemId } }, create: { serviceId, itemId, qty }, update: { qty } });
  await audit({ userId: user.id, action: "UPDATE", entity: "ServiceCost", entityId: serviceId, detail: `supply ${itemId} × ${qty}` });
  svcBack(`&open=${serviceId}&saved=1`);
}

export async function removeSupply(serviceId: string, supplyId: string) {
  const user = await requirePermission("accounting:manage");
  await db.serviceSupply.delete({ where: { id: supplyId } });
  await audit({ userId: user.id, action: "UPDATE", entity: "ServiceCost", entityId: serviceId, detail: "supply removed" });
  svcBack(`&open=${serviceId}&saved=1`);
}
