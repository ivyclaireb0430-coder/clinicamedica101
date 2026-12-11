"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Day = { date: string; slots: string[] };

const TZ = "Asia/Manila";
const REF_KEY = "konsulta:ref";
const REF_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * Owner, Dec 7 2026: the whole konsulta in one short form for ad leads. Name, mobile, what they feel, chat or video
 * (with the time picked right away from Doc's open slots), one consent. Payment comes on the next screen.
 */
export function StartForm({
  action,
  m,
  c,
  doctor,
  prefill,
  fees,
  videoMinutes,
  days,
  error,
}: {
  action: (formData: FormData) => void;
  m?: string;
  c?: string | null;
  doctor: string;
  prefill: { name: string; mobile: string; messengerName?: string };
  fees: { chat: number; video: number };
  videoMinutes: number;
  days: Day[];
  error?: string;
}) {
  const peso = (n: number) => (n > 0 ? `₱${n.toLocaleString("en-PH")}` : "Libre");
  const [choice, setChoice] = useState<"CHAT" | "VIDEO">("CHAT");
  // Affiliate code (Owner, Dec 11 2026): remembered on this phone, so a patient who opened the affiliate link and later
  // comes back, or opens the installed app (which starts at plain /konsulta), is still counted for that affiliate.
  const [refCode, setRefCode] = useState(c ?? "");
  useEffect(() => {
    try {
      if (c) localStorage.setItem(REF_KEY, JSON.stringify({ c, at: Date.now() }));
      else {
        const saved = JSON.parse(localStorage.getItem(REF_KEY) ?? "null") as { c?: string; at?: number } | null;
        if (saved?.c && saved.at && Date.now() - saved.at < REF_MAX_AGE_MS) setRefCode(saved.c);
      }
    } catch {}
  }, [c]);
  const [day, setDay] = useState(days[0]?.date ?? "");
  const [slot, setSlot] = useState("");
  const dayFmt = new Intl.DateTimeFormat("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: TZ });
  const timeFmt = new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: TZ });
  const slots = days.find((d) => d.date === day)?.slots ?? [];
  const videoOk = days.length > 0;

  return (
    <form action={action} id="form" className="card space-y-4">
      {m && <input type="hidden" name="m" value={m} />}
      {refCode && <input type="hidden" name="c" value={refCode} />}
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <div className="space-y-3">
        <div>
          <label className="label" htmlFor="name">Pangalan *</label>
          <input className="input" id="name" name="name" required maxLength={120} autoComplete="name" placeholder="hal. Maria Santos" defaultValue={prefill.name} />
        </div>
        <div>
          <label className="label" htmlFor="mobile">Mobile number *</label>
          <input className="input" id="mobile" name="mobile" type="tel" required autoComplete="tel" placeholder="0917 123 4567" defaultValue={prefill.mobile} />
          <p className="mt-0.5 text-xs text-slate-500">Dito namin ite-text ang sagot ni {doctor}.</p>
        </div>
        <div>
          <label className="label" htmlFor="concern">Ano po ang nararamdaman ninyo? *</label>
          <textarea
            className="input"
            id="concern"
            name="concern"
            required
            rows={4}
            maxLength={2000}
            placeholder="hal. 3 araw na akong may ubo at sipon, may lagnat kagabi. 35 years old, babae."
          />
          <p className="mt-0.5 text-xs text-slate-500">Isama po ang edad at kung may iniinom na gamot o allergy.</p>
        </div>
        <div>
          {/* Owner, Dec 8 2026: a place for lab and test results, right in the form. Optional. */}
          <label className="label" htmlFor="files">📎 Lab results o iba pang test (optional)</label>
          <input
            className="input text-sm"
            id="files"
            name="files"
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
            onChange={(e) => {
              // The whole form is sent at once (server limit 25 MB), so keep the files together under 20 MB.
              const files = Array.from(e.target.files ?? []);
              const total = files.reduce((n, f) => n + f.size, 0);
              e.target.setCustomValidity(
                files.length > 5 ? "Hanggang 5 file lang po." : total > 20 * 1024 * 1024 ? "Masyadong malaki: hanggang 20 MB lahat. Idagdag ang iba pagkatapos." : "",
              );
              e.target.reportValidity();
            }}
          />
          <p className="mt-0.5 text-xs text-slate-500">Picture o PDF, hanggang 5 file (20 MB lahat). Puwede ring idagdag pagkatapos.</p>
        </div>
      </div>

      <fieldset className="min-w-0 space-y-2">
        <legend className="label">Paano po ninyo gustong makausap si {doctor}? *</legend>
        <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${choice === "CHAT" ? "border-brand-500 bg-brand-50" : "border-slate-200"}`}>
          <input type="radio" name="choice" value="CHAT" className="mt-1" checked={choice === "CHAT"} onChange={() => setChoice("CHAT")} />
          <span>
            <b>💬 Chat lang · {peso(fees.chat)}</b>
            <span className="block text-xs text-slate-600">
              Ie-evaluate ni Doc ang inyong kaso. Mada-download ang e-reseta sa inyong konsulta page pagkatapos, mga 7 oras.
            </span>
          </span>
        </label>
        <label
          className={`flex items-start gap-3 rounded-lg border p-3 ${videoOk ? "cursor-pointer" : "opacity-60"} ${choice === "VIDEO" ? "border-brand-500 bg-brand-50" : "border-slate-200"}`}
        >
          <input type="radio" name="choice" value="VIDEO" className="mt-1" disabled={!videoOk} checked={choice === "VIDEO"} onChange={() => setChoice("VIDEO")} />
          <span>
            <b>📹 Video call kay Doc · {peso(fees.video)}</b>
            <span className="block text-xs text-slate-600">
              {videoOk
                ? `${videoMinutes} minuto sa Messenger, sa oras na pipiliin ninyo. Mada-download ang e-reseta pagkatapos ng call.`
                : "Walang bakanteng oras ngayon. Piliin muna ang chat."}
            </span>
          </span>
        </label>
      </fieldset>

      {choice === "VIDEO" && videoOk && (
        <fieldset className="min-w-0 space-y-2 rounded-lg border border-sky-200 bg-sky-50/60 p-3">
          <legend className="px-1 text-sm font-semibold">Pumili ng araw at oras</legend>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {days.map((d) => (
              <button
                key={d.date}
                type="button"
                onClick={() => {
                  setDay(d.date);
                  setSlot("");
                }}
                className={`shrink-0 rounded-lg border px-3 py-2 text-sm ${d.date === day ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white"}`}
              >
                {dayFmt.format(new Date(`${d.date}T12:00:00+08:00`))}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {slots.map((s) => (
              <label
                key={s}
                className={`cursor-pointer rounded-lg border px-2 py-2 text-center text-sm ${slot === s ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white"}`}
              >
                <input type="radio" name="videoAt" value={s} className="sr-only" required checked={slot === s} onChange={() => setSlot(s)} />
                {timeFmt.format(new Date(s))}
              </label>
            ))}
          </div>
          <p className="text-xs text-slate-600">Oras sa Pilipinas. Booked na agad ito pagpindot sa ibaba.</p>
          <div className="pt-1">
            {/* Owner, Dec 8 2026: Doc calls the patient on Messenger at the chosen time. */}
            <label className="label" htmlFor="messengerName">Pangalan ninyo sa Messenger (Facebook) *</label>
            <input
              className="input"
              id="messengerName"
              name="messengerName"
              required
              maxLength={120}
              placeholder="hal. Maria Santos"
              defaultValue={prefill.messengerName ?? ""}
            />
            <p className="mt-0.5 text-xs text-slate-600">
              Tatawagan kayo ni {doctor} sa <b>Messenger</b> sa oras na pinili ninyo. Siguraduhing tama ang pangalan at naka-on ang Messenger.
            </p>
          </div>
        </fieldset>
      )}

      <label className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
        <input type="checkbox" name="consent" className="mt-0.5" required />
        <span>
          Pumapayag ako sa <Link href="/privacy" className="text-brand-700 underline" target="_blank">Privacy Notice</Link>: gagamitin ng clinic ang aking
          impormasyon para sa konsultang ito, at si {doctor} lang ang magbibigay ng assessment at reseta. Kung sasagot ako sa optional na mga tanong, galing ang
          mga ito sa AI na sinanay ni Doc. Alam kong <b>hindi ito para sa emergency</b>.
        </span>
      </label>

      <button className="btn w-full py-3 text-base">
        {choice === "VIDEO" ? `I-book ang video call · ${peso(fees.video)}` : `Ipadala kay Doc · ${peso(fees.chat)}`}
      </button>
      <p className="text-center text-xs text-slate-500">Susunod: magbayad sa GCash at i-upload ang screenshot. Tapos na!</p>
    </form>
  );
}
