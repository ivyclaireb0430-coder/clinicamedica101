import { readFile } from "node:fs/promises";
import path from "node:path";
import { auth } from "@/auth";
import { db } from "@/lib/db";

// Clinic staff only: the business card and flyer live in assets/materials (not public/), so they can't be opened by direct link.
const FILES: Record<string, { type: string; download: string }> = {
  "card-front.png": { type: "image/png", download: "dr-irene-lim-card-front.png" },
  "card-back.png": { type: "image/png", download: "dr-irene-lim-card-back.png" },
  "card-print.pdf": { type: "application/pdf", download: "dr-irene-lim-business-card-print.pdf" },
  "cards-A4-printable.pdf": { type: "application/pdf", download: "dr-irene-lim-cards-A4-printable.pdf" },
  "flyer-tl-outside.png": { type: "image/png", download: "clinica-medica-101-flyer-taglish-labas.png" },
  "flyer-tl-inside.png": { type: "image/png", download: "clinica-medica-101-flyer-taglish-loob.png" },
  "flyer-en-outside.png": { type: "image/png", download: "clinica-medica-101-flyer-english-outside.png" },
  "flyer-en-inside.png": { type: "image/png", download: "clinica-medica-101-flyer-english-inside.png" },
  "flyer-tl.pdf": { type: "application/pdf", download: "clinica-medica-101-trifold-TAGLISH.pdf" },
  "flyer-en.pdf": { type: "application/pdf", download: "clinica-medica-101-trifold-ENGLISH.pdf" },
};

export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const session = await auth();
  const user = session?.user?.id ? await db.user.findUnique({ where: { id: session.user.id } }) : null;
  if (!user?.active) return new Response("Not found", { status: 404 });
  const { file } = await params;
  const f = Object.hasOwn(FILES, file) ? FILES[file] : undefined;
  if (!f) return new Response("Not found", { status: 404 });
  const bytes = await readFile(path.join(process.cwd(), "assets", "materials", file));
  const download = new URL(req.url).searchParams.has("download");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": f.type,
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${f.download}"`,
      "Cache-Control": "private, no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
