"use client";

import { useState } from "react";

/**
 * Doc's signature for the e-reseta (Owner, Dec 16 2026). A phone photo of the pen signature on white paper is cleaned here,
 * in the browser: the paper (and its shadows) becomes transparent, the ink becomes clean and dark, and the picture is cropped to the ink.
 * Only the cleaned PNG is sent to the server.
 */
export function SignatureUpload({ current }: { current?: string }) {
  const [preview, setPreview] = useState<string>("");
  const [cleaned, setCleaned] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function onFile(file: File | undefined) {
    setError("");
    setPreview("");
    setCleaned("");
    if (!file) return;
    setBusy(true);
    try {
      const png = await cleanSignature(file);
      setCleaned(png);
      setPreview(png);
    } catch {
      setError("Could not read the picture. Try a JPG or PNG taken with a phone.");
    } finally {
      setBusy(false);
    }
  }

  const shown = preview || current;
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
      <div className="flex h-28 w-56 shrink-0 items-end justify-center rounded-lg border border-slate-200 bg-white px-2 pb-2">
        {shown ? (
          <div className="w-full border-b border-slate-500 text-center">
            <img src={shown} alt="Doc's signature" className="mx-auto -mb-2 h-20 max-w-full object-contain object-bottom" />
          </div>
        ) : (
          <p className="pb-6 text-xs text-slate-500">No signature yet</p>
        )}
      </div>
      <div className="space-y-2">
        <input className="input" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => onFile(e.target.files?.[0])} />
        <input type="hidden" name="signaturePng" value={cleaned} />
        {busy && <p className="muted text-xs">Cleaning up the picture…</p>}
        {error && <p className="text-xs text-red-700">{error}</p>}
        {preview && <p className="text-xs text-emerald-700">This is how it will look on the e-prescription. Press Save to use it.</p>}
        {current && !preview && (
          <label className="flex items-center gap-2"><input type="checkbox" name="removeSignature" /> Remove signature</label>
        )}
      </div>
    </div>
  );
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

async function cleanSignature(file: File): Promise<string> {
  const img = await loadImage(file);
  // Work at up to 1600 px on the long side.
  const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * scale);
  const h = Math.round(img.naturalHeight * scale);
  const work = document.createElement("canvas");
  work.width = w;
  work.height = h;
  const ctx = work.getContext("2d", { willReadFrequently: true })!;
  // White first, so an already transparent PNG reads as ink on paper.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;

  // Paper brightness around each point (shadows, uneven light): a blurred, slightly brightened copy.
  const bgCanvas = document.createElement("canvas");
  bgCanvas.width = w;
  bgCanvas.height = h;
  const bgCtx = bgCanvas.getContext("2d", { willReadFrequently: true })!;
  bgCtx.filter = `blur(${Math.max(8, Math.round(Math.max(w, h) / 60))}px) brightness(1.04)`;
  bgCtx.drawImage(work, 0, 0);
  const bg = bgCtx.getImageData(0, 0, w, h).data;

  // Where ink is dense (a tightly cropped picture), the blur darkens too: never take the paper as darker than 60% of the bright paper.
  const lums = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lums[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
  const brightPaper = Float32Array.from(lums).sort()[Math.floor(w * h * 0.9)];
  const ink = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const lum = lums[i];
    const paper = Math.max(1, 0.6 * brightPaper, 0.299 * bg[i * 4] + 0.587 * bg[i * 4 + 1] + 0.114 * bg[i * 4 + 2]);
    const r = Math.min(1, lum / paper);
    const v = Math.max(0, Math.min(1, (0.8 - r) / 0.45));
    ink[i] = v < 0.08 ? 0 : v;
  }

  // Keep the strokes, drop specks and dust: connected pieces of strong ink at least 5% the size of the biggest stroke.
  const label = new Int32Array(w * h);
  const sizes: number[] = [0];
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (ink[i] < 0.3 || label[i]) continue;
    const id = sizes.length;
    let n = 0;
    label[i] = id;
    stack.push(i);
    while (stack.length) {
      const j = stack.pop()!;
      n++;
      const x = j % w;
      const y = (j - x) / w;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const k = yy * w + xx;
          if (!label[k] && ink[k] >= 0.3) {
            label[k] = id;
            stack.push(k);
          }
        }
    }
    sizes.push(n);
  }
  // Bounding box of each piece, to drop paper edges and folds: long lines that reach outside the signature.
  const box = sizes.map(() => [w, h, 0, 0]);
  for (let i = 0; i < w * h; i++) {
    const id = label[i];
    if (!id) continue;
    const x = i % w;
    const y = (i - x) / w;
    const b = box[id];
    if (x < b[0]) b[0] = x;
    if (y < b[1]) b[1] = y;
    if (x > b[2]) b[2] = x;
    if (y > b[3]) b[3] = y;
  }
  // Paper edges and folds reach the side of the photo; the signature is the biggest piece that does not (any piece, if all of them do).
  const touches = sizes.map((_, id) => {
    const b = box[id];
    return b[0] <= 2 || b[1] <= 2 || b[2] >= w - 3 || b[3] >= h - 3;
  });
  const edge = touches.every((t, id) => t || id === 0) ? touches.map(() => false) : touches;
  let mainId = 0;
  for (let id = 1; id < sizes.length; id++) if (!edge[id] && sizes[id] > sizes[mainId]) mainId = id;
  if (!mainId) throw new Error("no signature");
  const mainSize = sizes[mainId];
  // Every other stroke of the signature (pen lifts), without specks.
  const keepId = sizes.map((n, id) => id > 0 && !edge[id] && n >= mainSize * 0.05);
  // Grow the kept strokes a little so their soft edges stay.
  const keep = new Uint8Array(w * h);
  const grow = 4;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let i = 0; i < w * h; i++) {
    if (!label[i] || !keepId[label[i]]) continue;
    const x = i % w;
    const y = (i - x) / w;
    for (let dy = -grow; dy <= grow; dy++)
      for (let dx = -grow; dx <= grow; dx++) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h) keep[yy * w + xx] = 1;
      }
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  const pad = 12;
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(w - 1, x1 + pad);
  y1 = Math.min(h - 1, y1 + pad);
  const cw = x1 - x0 + 1;
  const ch = y1 - y0 + 1;

  const out = document.createElement("canvas");
  out.width = cw;
  out.height = ch;
  const octx = out.getContext("2d")!;
  const data = octx.createImageData(cw, ch);
  for (let y = 0; y < ch; y++)
    for (let x = 0; x < cw; x++) {
      const i = (y + y0) * w + (x + x0);
      const o = (y * cw + x) * 4;
      data.data[o] = 17;
      data.data[o + 1] = 24;
      data.data[o + 2] = 39;
      data.data[o + 3] = keep[i] ? Math.round(ink[i] * 255) : 0;
    }
  octx.putImageData(data, 0, 0);

  // At most 700 px on the long side: sharp on paper, small to store.
  const s = Math.min(1, 700 / Math.max(cw, ch));
  if (s === 1) return out.toDataURL("image/png");
  const small = document.createElement("canvas");
  small.width = Math.round(cw * s);
  small.height = Math.round(ch * s);
  const sctx = small.getContext("2d")!;
  sctx.imageSmoothingQuality = "high";
  sctx.drawImage(out, 0, 0, small.width, small.height);
  return small.toDataURL("image/png");
}
