import { readFile } from "node:fs/promises";
import path from "node:path";
import { auth } from "@/auth";
import { db } from "@/lib/db";

// Clinic staff only: the card files live outside public/ so they can't be opened by direct link.
const FILES: Record<string, { type: string; download: string }> = {
  "card-front.png": { type: "image/png", download: "dr-irene-lim-card-front.png" },
  "card-back.png": { type: "image/png", download: "dr-irene-lim-card-back.png" },
  "card-print.pdf": { type: "application/pdf", download: "dr-irene-lim-business-card-print.pdf" },
  "cards-A4-printable.pdf": { type: "application/pdf", download: "dr-irene-lim-cards-A4-printable.pdf" },
};

export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const session = await auth();
  const user = session?.user?.id ? await db.user.findUnique({ where: { id: session.user.id } }) : null;
  if (!user?.active) return new Response("Not found", { status: 404 });
  const { file } = await params;
  const f = Object.hasOwn(FILES, file) ? FILES[file] : undefined;
  if (!f) return new Response("Not found", { status: 404 });
  const bytes = await readFile(path.join(process.cwd(), "assets", "business-card", file));
  const download = new URL(req.url).searchParams.has("download");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": f.type,
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${f.download}"`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
