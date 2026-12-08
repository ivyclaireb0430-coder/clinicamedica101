import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { readEncryptedFile } from "@/lib/files";
import { audit } from "@/lib/audit";
import { consultCookieName, consultCookieValid } from "@/lib/consult/store";

// The patient downloads Doc's uploaded reseta (Owner, Dec 8 2026). Only Doc's files, only for this konsulta, and only in the
// browser that started it or knows the mobile number (the konsulta cookie).
export async function GET(_req: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const session = await db.consultSession.findUnique({ where: { token }, select: { id: true } });
  if (!session || !consultCookieValid(session.id, (await cookies()).get(consultCookieName(session.id))?.value)) {
    return new Response("Not found", { status: 404 });
  }
  const f = await db.consultFile.findUnique({ where: { id } });
  if (!f || f.sessionId !== session.id || !f.byDoctor) return new Response("Not found", { status: 404 });
  const bytes = await readEncryptedFile(f.storageKey);
  await audit({ action: "VIEW", entity: "ConsultFile", entityId: f.id, detail: "patient downloaded the doctor's reseta" });
  const ext = f.mimeType === "application/pdf" ? "pdf" : (f.mimeType.split("/")[1] ?? "jpg").replace("jpeg", "jpg");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": f.mimeType,
      "Content-Disposition": `attachment; filename="reseta-${f.createdAt.toISOString().slice(0, 10)}.${ext}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
