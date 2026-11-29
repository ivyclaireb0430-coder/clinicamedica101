import { auth } from "@/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/roles";
import { readEncryptedFile } from "@/lib/files";
import { audit } from "@/lib/audit";

/** The patient's GCash receipt screenshot, for whoever confirms payments (billing). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const user = session?.user?.id ? await db.user.findUnique({ where: { id: session.user.id } }) : null;
  if (!user?.active || !can(user.role, "billing:read")) return new Response("Not found", { status: 404 });
  const { id } = await params;
  const p = await db.consultPayment.findUnique({ where: { id } });
  if (!p?.proofKey) return new Response("Not found", { status: 404 });
  const bytes = await readEncryptedFile(p.proofKey);
  await audit({ userId: user.id, action: "VIEW", entity: "ConsultPayment", entityId: id, detail: "GCash screenshot" });
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": p.proofMime || "image/png", "Content-Disposition": "inline", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
