import { db } from "../db";
import { audit } from "../audit";
import { nextReceiptNo } from "../billing";
import { getNumberSetting, getSetting } from "../settings";
import { todayManila } from "../time";

export const PAYMENT_KINDS = ["CHAT", "VIDEO"] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];
export const PAYMENT_KIND_LABELS: Record<PaymentKind, string> = { CHAT: "Chat konsulta", VIDEO: "Dagdag para sa video call" };

export const PAYMENT_STATUSES = ["UNPAID", "PENDING", "CONFIRMED", "REJECTED", "WAIVED"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  UNPAID: "Hindi pa bayad",
  PENDING: "I-check ang GCash",
  CONFIRMED: "Bayad na",
  REJECTED: "Hindi tugma ang bayad",
  WAIVED: "Libre",
};
export const PAYMENT_TONE: Record<PaymentStatus, string> = {
  UNPAID: "bg-slate-100 text-slate-700",
  PENDING: "bg-amber-100 text-amber-800",
  CONFIRMED: "bg-emerald-100 text-emerald-800",
  REJECTED: "bg-red-100 text-red-800",
  WAIVED: "bg-sky-100 text-sky-800",
};

export type ConsultFees = { chat: number; video: number; videoAddon: number };

/** The konsulta fees in whole pesos. The video add-on is what a chat patient pays on top when Doc schedules a video call. */
export function feesFrom(chat: number, video: number): ConsultFees {
  const c = Math.max(0, Math.round(Number.isFinite(chat) ? chat : 0));
  const v = Math.max(0, Math.round(Number.isFinite(video) ? video : 0));
  return { chat: c, video: v, videoAddon: Math.max(0, v - c) };
}

export async function consultFees(): Promise<ConsultFees> {
  return feesFrom(await getNumberSetting("consultFeeChatPhp"), await getNumberSetting("consultFeeVideoPhp"));
}

export function peso(n: number): string {
  return `₱${n.toLocaleString("en-PH")}`;
}

/** A GCash reference no. is 13 digits; accept spaces or dashes and a little leeway, but never letters. */
export function normalizeGcashRef(raw: string): string | null {
  const digits = raw.replace(/[\s-]/g, "");
  return /^\d{8,20}$/.test(digits) ? digits : null;
}

/** Paid enough for this part of the konsulta: confirmed by staff, waived, or there was nothing to pay. */
export function isSettled(p: { status: string } | null | undefined): boolean {
  return !p || p.status === "CONFIRMED" || p.status === "WAIVED";
}

/** Short text for the AI and the patient, e.g. "₱500 (chat), ₱1,000 kung may video call kay Doc. Bayad sa GCash." */
export function feeSummary(fees: ConsultFees): string {
  if (!fees.chat && !fees.video) return "";
  const parts = [fees.chat ? `${peso(fees.chat)} para sa chat konsulta` : "Libre ang chat konsulta"];
  if (fees.videoAddon) parts.push(`${peso(fees.video)} kung may video call kay Doc`);
  return `${parts.join(", ")}. Bayad sa GCash.`;
}

export async function gcashDetails() {
  const [name, number, qrKey] = await Promise.all([getSetting("consultGcashName"), getSetting("consultGcashNumber"), getSetting("consultGcashQrKey")]);
  return { name, number, hasQr: Boolean(qrKey) };
}

export async function payFirst(): Promise<boolean> {
  return (await getSetting("consultPayFirst")) === "1";
}

const OPEN_PAYMENT = ["UNPAID", "PENDING", "REJECTED"];

/** Konsulta whose chat fee is paid, waived, or free: these are the ones for Doc. */
export const chatPaidWhere = { payments: { none: { kind: "CHAT", status: { in: OPEN_PAYMENT } } } };
/** Konsulta still waiting for the chat fee. */
export const chatUnpaidWhere = { payments: { some: { kind: "CHAT", status: { in: OPEN_PAYMENT } } } };

/** Where-filter for "waiting for Doc": with pay-first on, only konsulta that are paid. */
export async function reviewWhere() {
  return (await payFirst()) ? { status: "SUBMITTED", ...chatPaidWhere } : { status: "SUBMITTED" };
}

/** Create the payment request for one part of a konsulta, once. Nothing to pay (fee 0) makes no row. */
export async function requestConsultPayment(sessionId: string, kind: PaymentKind, amountPhp: number) {
  if (amountPhp <= 0) return null;
  return db.consultPayment.upsert({
    where: { sessionId_kind: { sessionId, kind } },
    create: { sessionId, kind, amountPhp },
    update: {},
  });
}

/**
 * Staff confirmed the money is in the clinic's GCash. When the konsulta belongs to a patient record, it also goes into Billing
 * as a consultation charge and a GCash acknowledgement receipt, so daily collections and the patient ledger include it.
 */
export async function confirmConsultPayment(paymentId: string, userId: string) {
  const p = await db.consultPayment.findUniqueOrThrow({ where: { id: paymentId }, include: { session: { select: { patientId: true } } } });
  if (p.status === "CONFIRMED") return p;
  let billingPaymentId: string | null = p.billingPaymentId;
  const patientId = p.session.patientId;
  if (patientId && !billingPaymentId) {
    const date = todayManila();
    await db.charge.create({
      data: { patientId, date, category: "CONSULTATION", description: `Online konsulta: ${PAYMENT_KIND_LABELS[p.kind as PaymentKind] ?? p.kind}`, amountPhp: p.amountPhp, createdById: userId },
    });
    for (let attempt = 0; ; attempt++) {
      try {
        const pay = await db.payment.create({
          data: { patientId, date, amountPhp: p.amountPhp, method: "GCASH", reference: p.reference, notes: "Online konsulta", receiptNo: await nextReceiptNo(date), receivedById: userId },
        });
        billingPaymentId = pay.id;
        break;
      } catch (err) {
        if (attempt >= 2 || !(err instanceof Error && err.message.includes("Unique constraint"))) throw err;
      }
    }
  }
  const updated = await db.consultPayment.update({
    where: { id: paymentId },
    data: { status: "CONFIRMED", reviewedAt: new Date(), reviewedById: userId, rejectReason: null, billingPaymentId },
  });
  await audit({ userId, action: "APPROVE", entity: "ConsultPayment", entityId: paymentId, detail: `GCash ₱${p.amountPhp} confirmed${billingPaymentId ? " (receipt in Billing)" : ""}` });
  await notifyDoctorIfNowReady(p.sessionId);
  await notifyPatientPaid(p.sessionId, p.kind);
  return updated;
}

/** A sent konsulta just became paid (confirmed or made free): now it is Doc's turn, so email her. */
export async function notifyDoctorIfNowReady(sessionId: string) {
  const s = await db.consultSession.findUnique({ where: { id: sessionId }, select: { status: true } });
  if (s?.status !== "SUBMITTED") return;
  const { notifyDoctorConsult } = await import("./store");
  await notifyDoctorConsult().catch(() => undefined);
}

/**
 * Tell the patient their GCash payment is confirmed and what happens next: for the konsulta fee, by when Doc's reply and
 * e-reseta will be ready; for the video call, the call time.
 */
export async function notifyPatientPaid(sessionId: string, kind: string) {
  const s = await db.consultSession.findUnique({ where: { id: sessionId }, select: { status: true, videoAt: true } });
  if (!s) return;
  const { notifyPatientConsult } = await import("./store");
  if (kind === "CHAT" && s.status === "SUBMITTED") await notifyPatientConsult(sessionId, "paid").catch(() => undefined);
  if (kind === "VIDEO" && s.videoAt && s.videoAt > new Date() && ["ACTIVE", "SUBMITTED", "SENT"].includes(s.status)) {
    await notifyPatientConsult(sessionId, "video-paid").catch(() => undefined);
  }
}
