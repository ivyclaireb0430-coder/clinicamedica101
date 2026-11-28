"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

// "I-install ang app" card for patients. Chrome/Edge/Samsung on Android and laptops fire `beforeinstallprompt`, so we
// show a one-tap Install button. iPhone/iPad Safari has no such event: we show the Share → Add to Home Screen steps.
// Hidden once the patient is already inside the installed app, or after they close the card.

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type Platform = "ios" | "ios-other" | "android" | "desktop";

const DISMISS_KEY = "konsulta:install-dismissed";

function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac; touch support gives it away.
  const isIos = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (isIos) return /CriOS|FxiOS|EdgiOS|FBAN|FBAV|Instagram|Messenger/.test(ua) ? "ios-other" : "ios";
  if (/Android/.test(ua)) return "android";
  return "desktop";
}

function isInstalled() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function InstallApp({ compact }: { compact?: boolean }) {
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [promptEvent, setPromptEvent] = useState<InstallEvent | null>(null);
  const [hidden, setHidden] = useState(true);
  const [done, setDone] = useState(false);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    if (isInstalled()) return;
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === "1";
    } catch {}
    if (dismissed) return;
    setPlatform(detectPlatform());
    setHidden(false);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as InstallEvent);
    };
    const onInstalled = () => setDone(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (hidden || !platform) return null;

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {}
    setHidden(true);
  }

  async function install() {
    if (!promptEvent) return setShowSteps(true);
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    setPromptEvent(null);
    if (choice.outcome === "accepted") setDone(true);
  }

  if (done) {
    return (
      <div className="card mb-4 border-emerald-200 bg-emerald-50 text-sm text-emerald-900 print:hidden">
        ✅ Naka-install na po! Hanapin ang <b>CM Konsulta</b> sa inyong home screen o apps.
      </div>
    );
  }

  return (
    <div className="card mb-4 space-y-3 text-sm print:hidden" role="region" aria-label="I-install ang app">
      <div className="flex items-start gap-3">
        <img src="/brand/icon-192.png" alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 bg-white" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">I-install ang CM Konsulta app</p>
          <p className="text-slate-600">
            {compact
              ? "Para madali kayong makabalik dito at makita ang sagot ni Doc."
              : "Ilagay sa phone o laptop para isang pindot na lang ang online konsulta, at madaling makita ang sagot at e-reseta ni Doc."}
          </p>
        </div>
        <button type="button" onClick={dismiss} className="-mr-1 -mt-1 shrink-0 rounded p-1 text-lg leading-none text-slate-400 hover:text-slate-700" aria-label="Isara">
          ×
        </button>
      </div>

      {platform === "ios" && <IosSteps />}
      {platform === "ios-other" && (
        <p className="rounded-lg bg-sky-50 p-2 text-sky-900">
          Sa iPhone, sa <b>Safari</b> lang ito puwedeng i-install. Kopyahin ang link, buksan sa Safari, saka sundin ang steps doon.{" "}
          <CopyLink />
        </p>
      )}
      {(platform === "android" || platform === "desktop") && (
        <>
          <button type="button" onClick={install} className="btn w-full py-2.5">
            📲 I-install ang app
          </button>
          {(showSteps || !promptEvent) && <OtherSteps platform={platform} />}
        </>
      )}
      <p className="text-xs text-slate-500">
        Libre at walang kailangang i-download sa Play Store o App Store. Ligtas pa rin: naka-encrypt ang inyong konsulta at kayo lang ang makakabukas.{" "}
        <Link href="/privacy" className="underline" target="_blank">Privacy Notice</Link>
      </p>
    </div>
  );
}

function IosSteps() {
  return (
    <ol className="space-y-1.5 rounded-lg bg-slate-50 p-3">
      <li>
        1. Pindutin ang <b>Share</b> button{" "}
        <svg aria-label="Share" role="img" viewBox="0 0 24 24" className="inline h-5 w-5 align-text-bottom text-sky-600" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
        </svg>{" "}
        sa ibaba (o sa itaas sa iPad).
      </li>
      <li>
        2. Mag-scroll pababa at piliin ang <b>Add to Home Screen</b> <span aria-hidden="true">➕</span>.
      </li>
      <li>
        3. Pindutin ang <b>Add</b>. Lalabas ang <b>CM Konsulta</b> sa inyong home screen.
      </li>
    </ol>
  );
}

function OtherSteps({ platform }: { platform: "android" | "desktop" }) {
  return platform === "android" ? (
    <ol className="space-y-1.5 rounded-lg bg-slate-50 p-3">
      <li>Kung walang lumabas pagpindot:</li>
      <li>
        1. Sa <b>Chrome</b>, pindutin ang <b>⋮</b> (tatlong tuldok) sa kanang itaas.
      </li>
      <li>
        2. Piliin ang <b>Add to Home screen</b> o <b>Install app</b>.
      </li>
      <li>
        3. Pindutin ang <b>Install</b>. Lalabas ang <b>CM Konsulta</b> sa inyong home screen.
      </li>
      <li className="text-xs text-slate-500">Kung galing kayo sa Messenger o Facebook, pindutin muna ang ⋮ at piliin ang &quot;Open in Chrome&quot;.</li>
    </ol>
  ) : (
    <ol className="space-y-1.5 rounded-lg bg-slate-50 p-3">
      <li>Kung walang lumabas pagpindot:</li>
      <li>
        1. Sa <b>Chrome</b> o <b>Edge</b>, hanapin ang install icon <span aria-hidden="true">⊕</span> sa kanan ng address bar.
      </li>
      <li>
        2. O pindutin ang <b>⋮</b> / <b>…</b> menu → <b>Cast, save, and share</b> → <b>Install page as app</b> (Chrome), o <b>Apps</b> →{" "}
        <b>Install this site as an app</b> (Edge).
      </li>
      <li>
        3. Pindutin ang <b>Install</b>. Mabubuksan ang <b>CM Konsulta</b> mula sa desktop o Start menu.
      </li>
    </ol>
  );
}

function CopyLink() {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="font-semibold text-brand-700 underline"
      onClick={() => {
        navigator.clipboard?.writeText(window.location.origin + "/konsulta").then(() => setCopied(true), () => {});
      }}
    >
      {copied ? "Nakopya na ✓" : "Kopyahin ang link"}
    </button>
  );
}
