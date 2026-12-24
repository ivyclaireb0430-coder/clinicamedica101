import { PDFDocument } from "pdf-lib";

// Owner, Dec 24 2026: photos taken with the camera in the chart form are saved as one PDF per section (one page each).

export const MAX_CAMERA_PAGES = 20;
const A4_WIDTH = 595.28; // points

/** One PDF with one page per photo (JPG or PNG), each page A4 wide with the photo's own proportions. */
export async function photosToPdf(photos: { bytes: Uint8Array; mimeType: string }[], title: string): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setCreator("Clinica Medica 101");
  for (const p of photos) {
    const img = p.mimeType === "image/png" ? await pdf.embedPng(p.bytes) : await pdf.embedJpg(p.bytes);
    const height = (img.height / img.width) * A4_WIDTH;
    const page = pdf.addPage([A4_WIDTH, height]);
    page.drawImage(img, { x: 0, y: 0, width: A4_WIDTH, height });
  }
  return Buffer.from(await pdf.save());
}
