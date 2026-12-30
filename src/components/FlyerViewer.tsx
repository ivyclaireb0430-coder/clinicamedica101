"use client";

import { useState } from "react";

const LANGS = [
  { key: "tl", label: "Taglish", outside: "Labas", inside: "Loob" },
  { key: "en", label: "English", outside: "Outside", inside: "Inside" },
] as const;

/** The trifold flyer: pick Taglish or English, then the outside or inside. Tap the picture to open it full size. */
export function FlyerViewer() {
  const [lang, setLang] = useState<(typeof LANGS)[number]["key"]>("tl");
  const [side, setSide] = useState<"outside" | "inside">("outside");
  const l = LANGS.find((x) => x.key === lang)!;
  const src = `/api/materials/flyer-${lang}-${side}.png`;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-center gap-2">
        {LANGS.map((x) => (
          <button key={x.key} type="button" onClick={() => setLang(x.key)} className={lang === x.key ? "btn" : "btn-secondary"} aria-pressed={lang === x.key}>
            {x.label}
          </button>
        ))}
        <span className="mx-1 hidden w-px bg-slate-200 sm:block" aria-hidden="true" />
        {(["outside", "inside"] as const).map((s) => (
          <button key={s} type="button" onClick={() => setSide(s)} className={side === s ? "btn" : "btn-secondary"} aria-pressed={side === s}>
            {l[s]}
          </button>
        ))}
      </div>
      <a href={src} target="_blank" rel="noopener" className="block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={`Trifold flyer, ${l.label}, ${l[side].toLowerCase()}`} className="w-full rounded-xl shadow-lg" />
      </a>
      <p className="muted text-center">Pindutin ang flyer para makita nang malaki.</p>
    </div>
  );
}
