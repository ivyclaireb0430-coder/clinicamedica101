"use client";

import { useEffect, useRef, useState } from "react";

const MAX_SIDE = 2000; // px: sharp enough to read handwriting, small enough to upload quickly
const MAX_PAGES = 20;

/** Shrink a camera photo to a JPEG (keeps the phone's rotation). Falls back to the original file if the browser can't. */
async function shrink(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    return blob ? new File([blob], `page-${Date.now()}.jpg`, { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

/**
 * Owner, Dec 24 2026: take pictures of the chart straight from the phone camera. Each picture is one page; on save,
 * the pages of this section become one PDF. The photos go up in a hidden file field named `name`.
 */
export function CameraCapture({ name }: { name: string }) {
  const [pages, setPages] = useState<{ file: File; url: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const hidden = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!hidden.current) return;
    const dt = new DataTransfer();
    for (const p of pages) dt.items.add(p.file);
    hidden.current.files = dt.files;
  }, [pages]);
  useEffect(() => () => pages.forEach((p) => URL.revokeObjectURL(p.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  async function add(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    const shot = await Promise.all([...files].filter((f) => f.type.startsWith("image/")).map(shrink));
    setPages((ps) => [...ps, ...shot.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, MAX_PAGES));
    setBusy(false);
  }

  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
      <label className="btn-secondary inline-flex cursor-pointer items-center gap-1">
        📷 {pages.length ? "Dagdag na pahina" : "Kunan ng picture"}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          onChange={(e) => { void add(e.target.files); e.target.value = ""; }}
          disabled={busy || pages.length >= MAX_PAGES}
        />
      </label>
      {/* Pictures from the phone's gallery join the same pages (shrunk the same way) and become part of the PDF. */}
      <label className="btn-secondary inline-flex cursor-pointer items-center gap-1">
        🖼️ Mula sa gallery
        <input
          type="file"
          accept="image/jpeg,image/png"
          multiple
          className="sr-only"
          onChange={(e) => { void add(e.target.files); e.target.value = ""; }}
          disabled={busy || pages.length >= MAX_PAGES}
        />
      </label>
      {busy && <span className="muted text-xs">Inaayos ang picture…</span>}
      </div>
      <input ref={hidden} type="file" name={name} multiple className="hidden" tabIndex={-1} aria-hidden="true" />
      {pages.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2">
            {pages.map((p, i) => (
              <div key={p.url} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt={`Pahina ${i + 1}`} className="h-20 w-16 rounded border border-slate-200 object-cover" />
                <span className="absolute bottom-0 left-0 rounded-tr bg-black/60 px-1 text-[10px] text-white">{i + 1}</span>
                <button
                  type="button"
                  aria-label={`Alisin ang pahina ${i + 1}`}
                  className="absolute -right-1 -top-1 h-5 w-5 rounded-full bg-red-600 text-xs leading-5 text-white"
                  onClick={() => setPages((ps) => ps.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <p className="muted text-xs">{pages.length} pahina → magiging 1 PDF pag-save.</p>
        </>
      )}
    </div>
  );
}
