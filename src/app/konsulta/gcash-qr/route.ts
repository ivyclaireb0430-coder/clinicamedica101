import { readEncryptedFile } from "@/lib/files";
import { getSetting } from "@/lib/settings";

// The clinic's GCash QR, shown to konsulta patients. Not personal data; kept with the other uploads.
export async function GET() {
  const [key, mime] = await Promise.all([getSetting("consultGcashQrKey"), getSetting("consultGcashQrMime")]);
  if (!key) return new Response("Not found", { status: 404 });
  const bytes = await readEncryptedFile(key).catch(() => null);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": mime || "image/png", "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" },
  });
}
