"use client";

import { useState } from "react";

const FRONT = "/api/business-card/card-front.png";
const BACK = "/api/business-card/card-back.png";

/** Doc's business card, front and back (services). Tap the card or the buttons to flip it. */
export function BusinessCard() {
  const [back, setBack] = useState(false);
  return (
    <div className="space-y-3">
      <div className="flex justify-center gap-2">
        <button type="button" onClick={() => setBack(false)} className={back ? "btn-secondary" : "btn"} aria-pressed={!back}>
          Harap
        </button>
        <button type="button" onClick={() => setBack(true)} className={back ? "btn" : "btn-secondary"} aria-pressed={back}>
          Likod (services)
        </button>
      </div>
      <button
        type="button"
        onClick={() => setBack((b) => !b)}
        className="block w-full [perspective:1200px]"
        aria-label={back ? "Business card, likod. Pindutin para makita ang harap." : "Business card, harap. Pindutin para makita ang likod."}
      >
        <div
          className="relative aspect-[1080/648] w-full transition-transform duration-500 [transform-style:preserve-3d]"
          style={{ transform: back ? "rotateY(180deg)" : "none" }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={FRONT} alt="Business card ni Dr. Irene Lim, harap" className="absolute inset-0 h-full w-full rounded-xl shadow-lg [backface-visibility:hidden]" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={BACK}
            alt="Business card, likod: mga serbisyo ng Clinica Medica 101 at QR code para mag-book"
            className="absolute inset-0 h-full w-full rounded-xl shadow-lg [backface-visibility:hidden] [transform:rotateY(180deg)]"
          />
        </div>
      </button>
      <p className="muted text-center">Pindutin ang card para baliktarin.</p>
    </div>
  );
}
