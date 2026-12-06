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
import { clinicHoursText, replyPromiseText, replyTiming, videoCallMinutes } from "@/lib/consult/schedule";

export const metadata = { title: "Online konsulta · Clinica Medica 101", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function KonsultaStartPage({ searchParams }: { searchParams: Promise<{ error?: string; m?: string }> }) {
  const { error, m } = await searchParams;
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

  return (
    <KonsultaShell>
      <MyConsults />
      <div className="card mb-4 space-y-3">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-sky-500 text-2xl text-white" aria-hidden="true">🩺</span>
          <div>
            <h1 className="text-xl font-bold leading-tight">Online konsulta</h1>
            <p className="text-sm text-slate-600">kay {doctor}</p>
          </div>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          🌙 <b>Bukas 24 oras ang chat konsulta.</b> Hindi ito live, kaya puwede kayong magsimula, magpadala kay Doc, at magbayad kahit gabi o madaling-araw.
          Babasahin ito ni {doctor} at sasagutin {replyPromiseText(timing.hours, timing.allHours)}.
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <b>Paano ito gumagana:</b> Gaya ng routine interview sa clinic bago kayo makita ni Doc, sasagutin muna ninyo sa chat ang mga tanong ni Doc tungkol sa inyong nararamdaman. Pagkatapos, babasahin ni {doctor}{" "}
          mismo ang buong usapan, at <b>siya ang magbibigay ng assessment at reseta</b> kung kailangan.
        </div>
        <ol className="space-y-1 text-sm">
          <li>1. Sagutin ang mga tanong ni Doc sa chat. Puwedeng mag-attach ng picture o lab result.</li>
          <li>2. Pindutin ang <b>Ipadala kay Doc</b>, at piliin kung chat lang o may video call.</li>
          <li>
            3. Makakatanggap kayo ng text o email kapag nakasagot na si {doctor}, <b>{replyPromiseText(timing.hours, timing.allHours)}</b>
            {fees.chat > 0 ? " matapos ma-confirm ang bayad" : " matapos ninyong ipadala"}. Kasama na rito ang e-reseta kung kailangan.
          </li>
        </ol>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
          <p className="font-semibold">⏰ Kailan sasagot si Doc?</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            <li>
              <b>Chat lang:</b> ipapakita sa inyong konsulta page ang eksaktong petsa at oras kung kailan asahan ang sagot at e-reseta.
            </li>
            <li>
              <b>Gusto ninyo ng video call:</b> piliin ito bago ipadala kay Doc, o kahit nakapagpadala na kayo ng chat lang, pindutin ang{" "}
              <b>Gusto ko ng video call</b> sa inyong konsulta page.
            </li>
            <li>
              <b>Kapag may video call na:</b> mag-aalok si {doctor} ng mga bakanteng oras sa schedule niya ({videoMin} minuto), at <b>kayo ang pipili</b> ng
              puwede sa inyo (o sasabihin kung kailan kayo puwede). Kapag pareho na kayong payag, ite-text o ie-email namin ang petsa at oras, may paalala pa bago
              ang call.
            </li>
          </ul>
          {hoursText && (
            <p className="mt-1 text-xs text-slate-600">
              Oras ng clinic: {hoursText}. Puwede kayong magpadala anumang oras; ang video call ay sa oras ng clinic lang
              {timing.allHours ? "" : ", at doon din binibilang ang oras ng sagot ni Doc"}.
            </p>
          )}
        </div>
        {(fees.chat > 0 || fees.videoAddon > 0) && (
          <div className="rounded-lg border border-brand-200 bg-brand-50/60 p-3 text-sm">
            <p className="font-semibold">💳 Bayad (GCash)</p>
            <ul className="mt-1 space-y-0.5">
              <li>Chat konsulta kay {doctor}: <b>{fees.chat ? peso(fees.chat) : "Libre"}</b></li>
              {fees.videoAddon > 0 && <li>Kung kailangan ng video call kay Doc: <b>{peso(fees.video)}</b> lahat (dagdag na {peso(fees.videoAddon)})</li>}
            </ul>
            <p className="mt-1 text-xs text-slate-600">Pipili kayo ng chat lang o may video call bago ipadala kay Doc. Puwede ring lumipat sa video call pagkatapos, babayaran lang ang dagdag. Ipapakita ang GCash QR pagkatapos ninyong magsimula.</p>
          </div>
        )}
        {feeNote && <p className="rounded-lg bg-sky-50 p-2 text-sm text-sky-900">{feeNote}</p>}
        <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-sm text-red-800">
          🚑 <b>Emergency?</b> (hirap huminga, sakit sa dibdib, nahimatay, matinding pagdurugo, iniisip saktan ang sarili) Huwag na pong mag-online:
          pumunta agad sa pinakamalapit na ER o tumawag sa <b>911</b>.
        </p>
      </div>

      <InstallApp />

      {error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <form action={startConsult} className="card space-y-3">
        <h2 className="font-semibold">Tungkol sa inyo</h2>
        {m && <input type="hidden" name="m" value={m} />}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="firstName">First name *</label>
            <input className="input" id="firstName" name="firstName" required maxLength={60} defaultValue={lead && lead.firstName !== "Messenger user" ? lead.firstName : ""} />
          </div>
          <div>
            <label className="label" htmlFor="lastName">Last name</label>
            <input className="input" id="lastName" name="lastName" maxLength={60} defaultValue={lead?.lastName ?? ""} />
          </div>
          <div>
            <label className="label" htmlFor="birthDate">Birthday *</label>
            <input className="input" id="birthDate" name="birthDate" type="date" required />
          </div>
          <div>
            <label className="label" htmlFor="sex">Sex *</label>
            <select className="input" id="sex" name="sex" required defaultValue="">
              <option value="" disabled>Pumili…</option>
              <option value="FEMALE">Female</option>
              <option value="MALE">Male</option>
              <option value="OTHER">Other</option>
              <option value="UNDISCLOSED">Prefer not to say</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="mobile">Mobile *</label>
            <input className="input" id="mobile" name="mobile" type="tel" required placeholder="0917 123 4567" defaultValue={lead?.mobile ?? ""} />
          </div>
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input className="input" id="email" name="email" type="email" defaultValue={lead?.email ?? ""} />
          </div>
        </div>

        <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
          <p className="font-semibold">Pahintulot (Data Privacy Act of 2012)</p>
          <label className="flex items-start gap-2">
            <input type="checkbox" name="consentPrivacy" className="mt-1" required />
            <span>
              Pinapayagan ko ang Clinica Medica 101 na kolektahin at gamitin ang aking personal at health information para sa online konsulta na ito,
              ayon sa <Link href="/privacy" className="text-brand-700 underline" target="_blank">Privacy Notice</Link>. Naka-encrypt ito at si {doctor} at ang
              awtorisadong clinic staff lang ang makakabasa.
            </span>
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" name="consentAi" className="mt-1" required />
            <span>
              Naiintindihan ko na ang mga tanong sa chat ay mula sa automated na sistema (AI) na sinanay ni {doctor}, hindi si {doctor} mismo habang nagcha-chat,
              at na ang aking mga sagot ay ipoproseso ng service provider ng clinic (Anthropic, sa labas ng Pilipinas) para lang sa konsultang ito. Ang assessment
              at reseta ay manggagaling lang kay {doctor}.
            </span>
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" name="consentEmergency" className="mt-1" required />
            <span>Naiintindihan ko na hindi ito para sa emergency. Sa emergency, pupunta ako sa ER o tatawag sa 911.</span>
          </label>
          <p className="text-xs text-slate-500">Puwede ninyong bawiin ang pahintulot at ipabura ang inyong data anumang oras sa pamamagitan ng pag-message sa clinic.</p>
        </div>

        <button className="btn w-full py-3 text-base">Simulan ang konsulta</button>
      </form>
    </KonsultaShell>
  );
}
