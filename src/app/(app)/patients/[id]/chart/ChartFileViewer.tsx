"use client";

import { useCallback, useEffect, useState } from "react";
import { PdfPages } from "./PdfPages";

/**
 * Opens a chart file inside the app, over the chart (Owner, Dec 28 2026: "d tlaga naeexit kapag nagbukas ng chart,
 * babalik lng dun sa menu ng chart"). Closing it, with ✕ or the phone's Back button, returns to the same spot in the
 * chart instead of leaving the app or opening a new tab.
 */
export function ChartFileViewer({ id, name, mimeType, src: fileSrc, children }: { id: string; name: string; mimeType: string; src?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const src = fileSrc ?? `/api/files/${id}`;

  const show = (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return; // keep "open in new tab" on desktop
    e.preventDefault();
    window.history.pushState({ chartViewer: id }, "");
    setOpen(true);
  };
  const close = useCallback(() => window.history.back(), []);

  useEffect(() => {
    if (!open) return;
    const onPop = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, close]);

  return (
    <>
      <a href={src} onClick={show} title={name} className="block overflow-hidden rounded-lg border border-slate-200 bg-slate-50 hover:border-brand-500">
        {children}
      </a>
      {open && (
        <div role="dialog" aria-modal="true" aria-label={name} className="fixed inset-0 z-[100] flex flex-col bg-slate-900/95">
          <div className="flex items-center gap-3 px-3 py-2 text-white" style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}>
            <button type="button" onClick={close} className="rounded-lg bg-white/15 px-3 py-2 text-sm font-medium hover:bg-white/25">← Bumalik sa chart</button>
            <span className="min-w-0 flex-1 truncate text-sm text-white/80">{name}</span>
            <a href={src} download={name} className="shrink-0 text-sm text-white/80 underline">I-download</a>
          </div>
          <div className="flex-1 overflow-auto p-2" onClick={(e) => e.target === e.currentTarget && close()}>
            {mimeType.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={src} alt={name} className="mx-auto max-w-full rounded bg-white" />
            ) : (
              <div className="mx-auto max-w-[1200px] rounded bg-white p-2">
                <PdfPages src={src} title={name} />
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
