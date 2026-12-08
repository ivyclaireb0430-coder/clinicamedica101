"use client";

import { useState } from "react";

/** A small "Kopyahin" button for one value (e.g. the patient's Messenger name, to paste in the Messenger search). */
export function CopyText({ text, label = "Kopyahin" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn-secondary px-3 py-1 text-xs"
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        });
      }}
    >
      {done ? "✓ Nakopya" : label}
    </button>
  );
}
