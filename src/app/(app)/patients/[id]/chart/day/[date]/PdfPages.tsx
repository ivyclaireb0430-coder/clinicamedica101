"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Shows every page of a chart PDF right on the page, one under the other, so Doc scrolls instead of opening each file
 * (Dec 28 2026). Pages are drawn with pdf.js in the browser, which works the same on iPhone, Android and desktop (a
 * frame shows only the first page on iPhone). The file never leaves the clinic's own server.
 */
export function PdfPages({ src, title }: { src: string; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "done" | "failed">("loading");

  useEffect(() => {
    let cancelled = false;
    let task: { destroy: () => Promise<void> } | null = null;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
        const bytes = await (await fetch(src, { credentials: "same-origin" })).arrayBuffer();
        const loading = pdfjs.getDocument({ data: bytes });
        task = loading;
        const pdf = await loading.promise;
        const el = box.current;
        if (!el || cancelled) return;
        el.replaceChildren();
        const width = Math.min(el.clientWidth || 800, 1200);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        for (let n = 1; n <= pdf.numPages && !cancelled; n++) {
          const page = await pdf.getPage(n);
          const scale = width / page.getViewport({ scale: 1 }).width;
          const viewport = page.getViewport({ scale: scale * dpr });
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.className = "mx-auto mb-2 block w-full max-w-[1200px] rounded border border-slate-100 bg-white";
          canvas.setAttribute("aria-label", `${title}, pahina ${n} ng ${pdf.numPages}`);
          el.appendChild(canvas);
          await page.render({ canvas, viewport }).promise;
        }
        if (!cancelled) setState("done");
      } catch {
        if (!cancelled) setState("failed");
      }
    })();
    return () => {
      cancelled = true;
      void task?.destroy();
    };
  }, [src, title]);

  return (
    <div>
      <div ref={box} />
      {state === "loading" && <p className="muted py-8 text-center text-sm">Binubuksan ang PDF…</p>}
      {state === "failed" && (
        <p className="py-8 text-center text-sm">
          Hindi maipakita dito ang PDF. <a href={src} target="_blank" rel="noreferrer" className="text-brand-700 underline">Buksan sa bagong tab</a>
        </p>
      )}
    </div>
  );
}
