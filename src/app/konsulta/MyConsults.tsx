"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

// Remembers this device's konsulta links so a patient who opens the installed app (or comes back later) can get
// back to their consult and Doc's reply. Only the link token is kept on the patient's own device; opening it still
// needs this browser's consult cookie or the patient's mobile number.

const KEY = "konsulta:mine";
const MAX = 5;
type Saved = { t: string; at: number };

function read(): Saved[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => x && typeof x.t === "string" && typeof x.at === "number") : [];
  } catch {
    return [];
  }
}

export function RememberConsult({ token }: { token: string }) {
  useEffect(() => {
    try {
      const rest = read().filter((x) => x.t !== token);
      localStorage.setItem(KEY, JSON.stringify([{ t: token, at: Date.now() }, ...rest].slice(0, MAX)));
    } catch {}
  }, [token]);
  return null;
}

export function MyConsults() {
  const [items, setItems] = useState<Saved[]>([]);
  useEffect(() => setItems(read()), []);
  if (items.length === 0) return null;
  return (
    <div className="card mb-4 space-y-2 text-sm">
      <h2 className="font-semibold">Ang inyong mga konsulta</h2>
      <ul className="space-y-1">
        {items.map((x) => (
          <li key={x.t}>
            <Link href={`/konsulta/${x.t}`} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50">
              <span>Konsulta noong {new Date(x.at).toLocaleDateString("fil-PH", { month: "short", day: "numeric", year: "numeric" })}</span>
              <span className="text-brand-700">Buksan →</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-xs text-slate-500">Dito makikita ang sagot at e-reseta ni Doc. Para magsimula ng bago, punan ang form sa ibaba.</p>
    </div>
  );
}
