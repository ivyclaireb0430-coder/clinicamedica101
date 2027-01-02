"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermission } from "@/lib/session";
import { audit } from "@/lib/audit";
import { getSetting, setSetting } from "@/lib/settings";
import { deleteEncryptedFile, saveEncryptedFile, validateUpload } from "@/lib/files";

export async function saveKonsultaSettings(formData: FormData) {
  const user = await requirePermission("settings:manage");
  const parsed = z
    .object({
      consultEnabled: z.enum(["0", "1"]),
      consultInMessenger: z.enum(["0", "1"]),
      consultDoctorName: z.string().trim().max(80),
      consultLicenseNo: z.string().trim().max(40),
      consultPtrNo: z.string().trim().max(40),
      consultS2No: z.string().trim().max(40),
      consultFeeNote: z.string().trim().max(300),
      consultMeetLink: z.string().trim().max(500).refine((v) => !v || /^https:\/\/\S+$/.test(v), "https links only"),
      consultZoomLink: z.string().trim().max(500).refine((v) => !v || /^https:\/\/\S+$/.test(v), "https links only"),
      consultVideoDefault: z.enum(["MESSENGER", "MEET", "ZOOM", "JITSI"]),
      consultDailyLimit: z.coerce.number().int().min(0).max(5000),
    })
    .safeParse({ consultEnabled: formData.get("consultEnabled") === "1" ? "1" : "0", consultInMessenger: formData.get("consultInMessenger") === "1" ? "1" : "0", ...Object.fromEntries(["consultDoctorName", "consultLicenseNo", "consultPtrNo", "consultS2No", "consultFeeNote", "consultMeetLink", "consultZoomLink", "consultVideoDefault", "consultDailyLimit"].map((k) => [k, formData.get(k) ?? ""])) });
  if (!parsed.success) redirect("/settings/konsulta?error=link");
  const d = parsed.data;
  if (d.consultEnabled === "1" && formData.get("doctorConsent") !== "on") {
    redirect("/settings/konsulta?error=consent");
  }
  for (const [k, v] of Object.entries(d)) await setSetting(k as Parameters<typeof setSetting>[0], String(v));
  await audit({ userId: user.id, action: "UPDATE", entity: "Setting", entityId: "konsulta", detail: `online konsulta ${d.consultEnabled === "1" ? "ON (doctor consent confirmed)" : "OFF"}` });
  revalidatePath("/settings/konsulta");
  redirect("/settings/konsulta?saved=1");
}

/** GCash payment settings: fees (0 = free), the clinic's GCash name/number and QR, and whether Doc's reply waits for payment. */
export async function saveKonsultaPayment(formData: FormData) {
  const user = await requirePermission("settings:manage");
  const parsed = z
    .object({
      consultFeeChatPhp: z.coerce.number().int().min(0).max(100000),
      consultFeeVideoPhp: z.coerce.number().int().min(0).max(100000),
      consultGcashName: z.string().trim().max(80),
      consultGcashNumber: z.string().trim().max(20).refine((v) => !v || /^(\+?63|0)9\d{2}[\s-]?\d{3}[\s-]?\d{4}$/.test(v), "GCash number"),
      consultPayFirst: z.enum(["0", "1"]),
    })
    .safeParse({
      ...Object.fromEntries(["consultFeeChatPhp", "consultFeeVideoPhp", "consultGcashName", "consultGcashNumber"].map((k) => [k, formData.get(k) ?? ""])),
      consultPayFirst: formData.get("consultPayFirst") === "1" ? "1" : "0",
    });
  if (!parsed.success) redirect(`/settings/konsulta?error=${parsed.error.issues[0].message === "GCash number" ? "gcash" : "fee"}#bayad`);
  const d = parsed.data;
  if (d.consultFeeVideoPhp && d.consultFeeVideoPhp < d.consultFeeChatPhp) redirect("/settings/konsulta?error=fee#bayad");
  for (const [k, v] of Object.entries(d)) await setSetting(k as Parameters<typeof setSetting>[0], String(v));

  const qr = formData.get("gcashQr");
  const oldKey = await getSetting("consultGcashQrKey");
  if (qr instanceof File && qr.size > 0) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(qr.type) || validateUpload(qr)) redirect("/settings/konsulta?error=qr#bayad");
    const key = await saveEncryptedFile(Buffer.from(await qr.arrayBuffer()));
    await setSetting("consultGcashQrKey", key);
    await setSetting("consultGcashQrMime", qr.type);
    if (oldKey) await deleteEncryptedFile(oldKey);
  } else if (formData.get("removeQr") === "on" && oldKey) {
    await setSetting("consultGcashQrKey", "");
    await deleteEncryptedFile(oldKey);
  }
  await audit({
    userId: user.id,
    action: "UPDATE",
    entity: "Setting",
    entityId: "konsulta-payment",
    detail: `konsulta fees ₱${d.consultFeeChatPhp} chat / ₱${d.consultFeeVideoPhp} video, pay first ${d.consultPayFirst === "1" ? "ON" : "OFF"}`,
  });
  revalidatePath("/settings/konsulta");
  redirect("/settings/konsulta?saved=1#bayad");
}

/** How soon Doc replies to chat-only konsulta (clinic hours) and how long one video call slot is. */
export async function saveKonsultaTiming(formData: FormData) {
  const user = await requirePermission("settings:manage");
  const parsed = z
    .object({
      consultReplyHours: z.coerce.number().int().min(1).max(72),
      consultVideoMin: z.coerce.number().int().min(10).max(120),
      consultReplyClock: z.enum(["CLINIC", "ALL"]).default("CLINIC"),
    })
    .safeParse({
      consultReplyHours: formData.get("consultReplyHours"),
      consultVideoMin: formData.get("consultVideoMin"),
      consultReplyClock: formData.get("consultReplyClock") ?? undefined,
    });
  if (!parsed.success) redirect("/settings/konsulta?error=timing#oras");
  for (const [k, v] of Object.entries(parsed.data)) await setSetting(k as Parameters<typeof setSetting>[0], String(v));
  await audit({
    userId: user.id,
    action: "UPDATE",
    entity: "Setting",
    entityId: "konsulta-timing",
    detail: `konsulta reply within ${parsed.data.consultReplyHours} ${parsed.data.consultReplyClock === "ALL" ? "hours (24/7)" : "clinic hours"}, video call ${parsed.data.consultVideoMin} min`,
  });
  revalidatePath("/settings/konsulta");
  redirect("/settings/konsulta?saved=1#oras");
}

/** Doc's signature for the online e-reseta: a transparent PNG, already cleaned in the browser (SignatureUpload). */
export async function saveKonsultaSignature(formData: FormData) {
  const user = await requirePermission("settings:manage");
  const png = String(formData.get("signaturePng") ?? "");
  const oldKey = await getSetting("consultSignatureKey");
  if (png) {
    const m = png.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
    const bytes = m ? Buffer.from(m[1], "base64") : null;
    // A real PNG, at most 2 MB.
    if (!bytes || bytes.length > 2 * 1024 * 1024 || !bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
      redirect("/settings/konsulta?error=signature#pirma");
    }
    const key = await saveEncryptedFile(bytes);
    await setSetting("consultSignatureKey", key);
    if (oldKey) await deleteEncryptedFile(oldKey);
    await audit({ userId: user.id, action: "UPDATE", entity: "Setting", entityId: "konsulta-signature", detail: "doctor's e-reseta signature uploaded" });
  } else if (formData.get("removeSignature") === "on" && oldKey) {
    await setSetting("consultSignatureKey", "");
    await deleteEncryptedFile(oldKey);
    await audit({ userId: user.id, action: "UPDATE", entity: "Setting", entityId: "konsulta-signature", detail: "doctor's e-reseta signature removed" });
  }
  revalidatePath("/settings/konsulta");
  redirect("/settings/konsulta?saved=1#pirma");
}
