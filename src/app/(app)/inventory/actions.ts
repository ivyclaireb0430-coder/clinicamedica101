"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import { audit } from "@/lib/audit";
import { ITEM_KIND_KEYS, itemOnHand } from "@/lib/inventory";
import { todayManila } from "@/lib/time";

const text = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" && v.trim() ? v.trim() : null;
};
const itemPage = (id: string, extra = "") => `/inventory/${id}${extra ? `?${extra}` : ""}`;
const fail = (id: string, msg: string): never => redirect(itemPage(id, `error=${encodeURIComponent(msg)}`));

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
const qty = z.coerce.number().int("Whole numbers only").positive("Quantity must be more than 0").max(1_000_000);
const pesos = z.coerce.number().int("Whole pesos only").min(0).max(10_000_000);

const itemFields = z.object({
  name: z.string().trim().min(1, "Enter the item name").max(100),
  kind: z.enum(ITEM_KIND_KEYS),
  unit: z.string().trim().min(1, "Enter the unit (hal. pc, box, vial)").max(20),
  sku: z.string().max(40).nullable(),
  reorderLevel: z.coerce.number().int().min(0).max(1_000_000),
  costPhp: pesos,
  pricePhp: pesos.nullable(),
  notes: z.string().max(300).nullable(),
});
const readItem = (fd: FormData) =>
  itemFields.safeParse({
    name: text(fd, "name"), kind: text(fd, "kind"), unit: text(fd, "unit"), sku: text(fd, "sku"),
    reorderLevel: text(fd, "reorderLevel") ?? 0, costPhp: text(fd, "costPhp") ?? 0, pricePhp: text(fd, "pricePhp"), notes: text(fd, "notes"),
  });

export async function createItem(fd: FormData) {
  const user = await requirePermission("inventory:manage");
  const parsed = readItem(fd);
  if (!parsed.success) redirect(`/inventory?new=1&error=${encodeURIComponent(parsed.error.issues[0].message)}`);
  const opening = z.coerce.number().int().min(0).max(1_000_000).safeParse(text(fd, "openingQty") ?? 0);
  if (!opening.success) redirect(`/inventory?new=1&error=${encodeURIComponent("Opening stock must be a whole number")}`);
  const item = await db.inventoryItem.create({ data: parsed.data! });
  if (opening.data! > 0) {
    await db.stockMovement.create({
      data: { itemId: item.id, type: "ADJUST", qty: opening.data!, date: todayManila(), note: "Opening stock", createdById: user.id },
    });
  }
  await audit({ userId: user.id, action: "CREATE", entity: "InventoryItem", entityId: item.id, detail: item.name });
  redirect(itemPage(item.id, "saved=created"));
}

export async function updateItem(itemId: string, fd: FormData) {
  const user = await requirePermission("inventory:manage");
  const parsed = readItem(fd);
  if (!parsed.success) fail(itemId, parsed.error.issues[0].message);
  await db.inventoryItem.update({ where: { id: itemId }, data: { ...parsed.data!, active: fd.get("active") !== "off" } });
  await audit({ userId: user.id, action: "UPDATE", entity: "InventoryItem", entityId: itemId });
  redirect(itemPage(itemId, "saved=updated"));
}

export async function setItemActive(itemId: string, active: boolean) {
  const user = await requirePermission("inventory:manage");
  await db.inventoryItem.update({ where: { id: itemId }, data: { active } });
  await audit({ userId: user.id, action: "UPDATE", entity: "InventoryItem", entityId: itemId, detail: active ? "restored" : "archived" });
  redirect(itemPage(itemId, `saved=${active ? "restored" : "archived"}`));
}

/** A delivery from a supplier. Its total cost is what Accounting counts as an inventory purchase. */
export async function receiveStock(itemId: string, fd: FormData) {
  const user = await requirePermission("inventory:manage");
  const parsed = z
    .object({
      qty, date, totalCostPhp: pesos, supplierName: z.string().max(80).nullable(), invoiceNo: z.string().max(40).nullable(),
      lotNo: z.string().max(40).nullable(), expiresOn: date.nullable(), note: z.string().max(200).nullable(),
    })
    .safeParse({
      qty: text(fd, "qty"), date: text(fd, "date") ?? todayManila(), totalCostPhp: text(fd, "totalCostPhp") ?? 0,
      supplierName: text(fd, "supplierName"), invoiceNo: text(fd, "invoiceNo"), lotNo: text(fd, "lotNo"),
      expiresOn: text(fd, "expiresOn"), note: text(fd, "note"),
    });
  if (!parsed.success) fail(itemId, parsed.error.issues[0].message);
  const d = parsed.data!;
  const unitCostPhp = Math.round(d.totalCostPhp / d.qty);
  const m = await db.stockMovement.create({ data: { itemId, type: "PURCHASE", ...d, unitCostPhp, createdById: user.id } });
  if (d.totalCostPhp > 0) await db.inventoryItem.update({ where: { id: itemId }, data: { costPhp: unitCostPhp } });
  await audit({ userId: user.id, action: "CREATE", entity: "StockMovement", entityId: m.id, detail: `PURCHASE +${d.qty} ₱${d.totalCostPhp}` });
  redirect(itemPage(itemId, "saved=received"));
}

/** Stock used in the clinic, or expired/damaged stock thrown away. */
export async function takeOutStock(itemId: string, fd: FormData) {
  const user = await requirePermission("inventory:write");
  const parsed = z
    .object({ type: z.enum(["USE", "EXPIRED"]), qty, date, note: z.string().max(200).nullable() })
    .safeParse({ type: text(fd, "type"), qty: text(fd, "qty"), date: text(fd, "date") ?? todayManila(), note: text(fd, "note") });
  if (!parsed.success) fail(itemId, parsed.error.issues[0].message);
  const d = parsed.data!;
  const available = await itemOnHand(itemId);
  if (d.qty > available) fail(itemId, `Kulang ang stock: ${available} lang ang natitira. Kung mali ang bilang, i-adjust muna ang stock count.`);
  const m = await db.stockMovement.create({ data: { itemId, type: d.type, qty: -d.qty, date: d.date, note: d.note, createdById: user.id } });
  await audit({ userId: user.id, action: "CREATE", entity: "StockMovement", entityId: m.id, detail: `${d.type} -${d.qty}` });
  redirect(itemPage(itemId, `saved=${d.type === "USE" ? "used" : "expired"}`));
}

/** Physical count: records the difference between the counted and the computed stock. */
export async function countStock(itemId: string, fd: FormData) {
  const user = await requirePermission("inventory:manage");
  const parsed = z
    .object({ counted: z.coerce.number().int("Whole numbers only").min(0).max(1_000_000), note: z.string().max(200).nullable() })
    .safeParse({ counted: text(fd, "counted"), note: text(fd, "note") });
  if (!parsed.success) fail(itemId, parsed.error.issues[0].message);
  const diff = parsed.data!.counted - (await itemOnHand(itemId));
  if (diff === 0) redirect(itemPage(itemId, "saved=countok"));
  const m = await db.stockMovement.create({
    data: { itemId, type: "ADJUST", qty: diff, date: todayManila(), note: parsed.data!.note ?? "Stock count", createdById: user.id },
  });
  await audit({ userId: user.id, action: "CREATE", entity: "StockMovement", entityId: m.id, detail: `ADJUST ${diff > 0 ? "+" : ""}${diff}` });
  redirect(itemPage(itemId, "saved=counted"));
}

export async function voidMovement(movementId: string, fd: FormData) {
  const user = await requirePermission("inventory:manage");
  const m = await db.stockMovement.findUniqueOrThrow({ where: { id: movementId } });
  const reason = text(fd, "reason");
  if (!reason) fail(m.itemId, "Give a reason for voiding");
  if (m.type === "SALE") fail(m.itemId, "Sales are voided from the patient's Billing tab (void the charge), so the bill and the stock stay in step.");
  await db.stockMovement.update({ where: { id: movementId }, data: { voidedAt: new Date(), voidReason: reason } });
  await audit({ userId: user.id, action: "VOID", entity: "StockMovement", entityId: movementId });
  redirect(itemPage(m.itemId, "saved=void"));
}

/** Sell a product or medicine to a patient: one Charge (category PRODUCT) on their bill and one SALE movement. */
export async function sellProduct(patientId: string, fd: FormData) {
  const user = await requirePermission("billing:write");
  const back = (extra: string) => `/patients/${patientId}?tab=billing&${extra}`;
  if (!can(user.role, "inventory:write")) redirect(back(`error=${encodeURIComponent("No access to inventory")}`));
  const parsed = z
    .object({ itemId: z.string().min(1, "Pick an item"), qty, date, amountPhp: pesos.nullable() })
    .safeParse({ itemId: text(fd, "itemId"), qty: text(fd, "qty") ?? 1, date: text(fd, "date") ?? todayManila(), amountPhp: text(fd, "amountPhp") });
  if (!parsed.success) redirect(back(`error=${encodeURIComponent(parsed.error.issues[0].message)}`));
  const d = parsed.data!;
  const item = await db.inventoryItem.findUnique({ where: { id: d.itemId } });
  if (!item || !item.active) redirect(back(`error=${encodeURIComponent("Item not found")}`));
  const amountPhp = d.amountPhp ?? (item!.pricePhp ?? 0) * d.qty;
  if (amountPhp <= 0) redirect(back(`error=${encodeURIComponent(`Walang presyo ang ${item!.name}. Ilagay ang amount.`)}`));

  const result = await db.$transaction(async (tx) => {
    const stock = await tx.stockMovement.aggregate({ where: { itemId: item!.id, voidedAt: null }, _sum: { qty: true } });
    const available = stock._sum.qty ?? 0;
    if (d.qty > available) return { error: `Kulang ang stock ng ${item!.name}: ${available} ${item!.unit} lang ang natitira.` };
    const charge = await tx.charge.create({
      data: {
        patientId, date: d.date, category: "PRODUCT", amountPhp, createdById: user.id,
        description: `${item!.name} × ${d.qty}`.slice(0, 120),
      },
    });
    const m = await tx.stockMovement.create({
      data: { itemId: item!.id, type: "SALE", qty: -d.qty, date: d.date, chargeId: charge.id, createdById: user.id },
    });
    return { charge, m };
  });
  if ("error" in result) redirect(back(`error=${encodeURIComponent(result.error!)}`));
  const { charge, m } = result as { charge: { id: string }; m: { id: string } };
  await audit({ userId: user.id, action: "CREATE", entity: "Charge", entityId: charge.id, detail: `PRODUCT ₱${amountPhp}` });
  await audit({ userId: user.id, action: "CREATE", entity: "StockMovement", entityId: m.id, detail: `SALE -${d.qty}` });
  redirect(back("saved=product"));
}
