import Link from "next/link";
import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { verifyBookingToken } from "@/lib/messenger/booking-link";
import { consultDoctorName, consultOpen } from "@/lib/consult/store";
import { startConsult } from "./actions";
import { consultFees, peso } from "@/lib/consult/payment";
import { KonsultaShell } from "./Shell";
import { InstallApp } from "./InstallApp";
import { MyConsults } from "./MyConsults";
import { clinicHoursText, replyPromiseText, replyTiming, videoCallMinutes, videoSlotDays } from "@/lib/consult/schedule";
import { StartForm } from "./StartForm";
import { campaignCodeFrom } from "@/lib/funnel";

export const metadata = { title: "Online konsulta · Clinica Medica 101", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function KonsultaStartPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : undefined;
  const m = typeof sp.m === "string" ? sp.m : undefined;
  // Affiliate / referral link: /konsulta?c=<code> (also ?ref= or ?utm_campaign=). Saved on the konsulta when submitted.
  const c = campaignCodeFrom(sp);
  const [open, doctor, feeNote, phone, fees, timing, videoMin] = await Promise.all([
    consultOpen(),
    consultDoctorName(),
    getSetting("consultFeeNote"),
    getSetting("clinicPhone"),
    consultFees(),
    replyTiming(),
    videoCallMinutes(),
  ]);
  const hoursText = clinicHoursText(timing.rules);

  if (!open) {
    return (
      <KonsultaShell>
        <div className="card space-y-2 text-center">
          <h1 className="text-xl font-bold">Hindi pa bukas ang online konsulta</h1>
          <p className="text-sm">
            Puwede po kayong mag-book ng consultation sa clinic. <Link className="text-brand-700 underline" href="/start">Mag-book dito</Link>
            {phone ? ` o tumawag sa ${phone}` : ""}.
          </p>
        </div>
      </KonsultaShell>
    );
  }

  // From Messenger: prefill the name and mobile we already have.
  const conversationId = m ? verifyBookingToken(m) : null;
  const lead = conversationId ? (await db.conversation.findUnique({ where: { id: conversationId }, include: { lead: true } }))?.lead : null;
  const name = lead && lead.firstName !== "Messenger user" ? [lead.firstName, lead.lastName].filter(Boolean).join(" ") : "";
  const slots = await videoSlotDays({ days: 7 });

  // Owner, Dec 7 2026: short and to the point for ad leads. Three steps, one screen of text, then the form.
  return (
    <KonsultaShell>
      <MyConsults />
      <div className="card mb-4 space-y-3">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-sky-500 text-2xl text-white" aria-hidden="true">🩺</span>
          <div>
            <h1 className="text-xl font-bold leading-tight">Online konsulta kay {doctor}</h1>
            <p className="text-sm text-slate-600">
              Chat {fees.chat ? peso(fees.chat) : "libre"}
              {fees.videoAddon > 0 ? ` · Video call ${peso(fees.video)}` : ""} · bayad sa GCash
            </p>
          </div>
        </div>
        <ol className="grid grid-cols-3 gap-2 text-center text-xs">
          <li className="rounded-lg bg-brand-50 p-2"><b className="block text-lg">1</b>Ikuwento ang nararamdaman</li>
          <li className="rounded-lg bg-brand-50 p-2"><b className="block text-lg">2</b>Magbayad sa GCash</li>
          <li className="rounded-lg bg-brand-50 p-2"><b className="block text-lg">3</b>Sasagot si Doc + e-reseta</li>
        </ol>
        <p className="text-sm text-slate-700">
          Si {doctor} mismo ang magbabasa at sasagot, {replyPromiseText(timing.hours, timing.allHours)} matapos ma-confirm ang bayad. Ite-text namin kayo.
          {hoursText ? <span className="block text-xs text-slate-500">Oras ng clinic: {hoursText}</span> : null}
        </p>
        {feeNote && <p className="rounded-lg bg-sky-50 p-2 text-sm text-sky-900">{feeNote}</p>}
        <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800">
          🚑 <b>Emergency?</b> (hirap huminga, sakit sa dibdib, nahimatay) Pumunta agad sa ER o tumawag sa <b>911</b>.
        </p>
      </div>

      <StartForm
        action={startConsult}
        m={m}
        c={c}
        doctor={doctor}
        prefill={{ name, mobile: lead?.mobile ?? "", messengerName: name }}
        fees={{ chat: fees.chat, video: fees.video }}
        videoMinutes={videoMin}
        days={slots.days}
        error={error}
      />

      <div className="mt-4">
        <InstallApp />
      </div>
    </KonsultaShell>
  );
}
