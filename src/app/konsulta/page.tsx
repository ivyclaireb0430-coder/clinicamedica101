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
import { clinicHoursText, replyClinicHours, replyPromiseText, videoCallMinutes } from "@/lib/consult/schedule";

export const metadata = { title: "Online konsulta · Clinica Medica 101", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function KonsultaStartPage({ searchParams }: { searchParams: Promise<{ error?: string; m?: string; choice?: string }> }) {
  const { error, m, choice } = await searchParams;
  const [open, doctor, feeNote, phone, fees, replyHours, videoMin, rules] = await Promise.all([
    consultOpen(),
    consultDoctorName(),
    getSetting("consultFeeNote"),
    getSetting("clinicPhone"),
    consultFees(),
    replyClinicHours(),
    videoCallMinutes(),
    db.scheduleRule.findMany(),
  ]);
  const hoursText = clinicHoursText(rules);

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
            <p className="text-sm text-slate-600">kay {doctor}, sa tulong ng kanyang secretary</p>
          </div>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <b>Paalala:</b> Ang unang magtatanong sa inyo ay ang <b>secretary ni Doc</b>, para maitala ang inyong kuwento. Hindi siya ang magdedesisyon:
          babasahin ni {doctor} mismo ang buong usapan, at <b>si {doctor} ang magbibigay ng assessment at reseta</b> kung kailangan.
        </div>
        <ol className="space-y-1 text-sm">
          <li>1. Piliin kung chat lang o may video call kay Doc, at punan ang form sa ibaba.</li>
          <li>2. Ikuwento sa secretary ni Doc ang inyong concern. Puwedeng mag-attach ng picture o lab result.</li>
          <li>3. Pindutin ang <b>Ipadala kay Doc</b>.</li>
          <li>
            4. Makakatanggap kayo ng text o email kapag nakasagot na si {doctor}, <b>{replyPromiseText(replyHours)}</b>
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
              <b>Kung may video call:</b> mag-aalok si {doctor} ng mga bakanteng oras sa schedule niya ({videoMin} minuto), at <b>kayo ang pipili</b> ng
              puwede sa inyo (o sasabihin kung kailan kayo puwede). Kapag pareho na kayong payag, ite-text o ie-email namin ang petsa at oras, may paalala pa bago
              ang call.
            </li>
          </ul>
          {hoursText && <p className="mt-1 text-xs text-slate-600">Oras ng clinic: {hoursText}. May face-to-face na pasyente rin si Doc, kaya sa mga oras na ito siya sumasagot online.</p>}
        </div>
        {(fees.chat > 0 || fees.videoAddon > 0) && (
          <div className="rounded-lg border border-brand-200 bg-brand-50/60 p-3 text-sm">
            <p className="font-semibold">💳 Bayad (GCash)</p>
            <ul className="mt-1 space-y-0.5">
              <li>Chat konsulta kay {doctor}: <b>{fees.chat ? peso(fees.chat) : "Libre"}</b></li>
              {fees.videoAddon > 0 && <li>Kung may video call kay Doc: <b>{peso(fees.video)}</b> lahat (dagdag na {peso(fees.videoAddon)})</li>}
            </ul>
            <p className="mt-1 text-xs text-slate-600">Ipapakita ang GCash QR pagkatapos ninyong ikuwento ang concern.</p>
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
        <fieldset className="space-y-2">
          <legend className="font-semibold">Paano po ninyo gustong makausap si {doctor}? *</legend>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50/60">
            <input type="radio" name="choice" value="CHAT" required className="mt-1" defaultChecked={choice === "CHAT"} />
            <span>
              <span className="block font-medium">💬 Chat lang ({fees.chat ? peso(fees.chat) : "Libre"})</span>
              <span className="block text-xs text-slate-600">Babasahin ni Doc ang inyong kuwento, at dito niya ipapadala ang sagot at e-reseta.</span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50/60">
            <input type="radio" name="choice" value="VIDEO" required className="mt-1" defaultChecked={choice === "VIDEO"} />
            <span>
              <span className="block font-medium">📹 May video call kay Doc ({fees.video ? peso(fees.video) : "Libre"})</span>
              <span className="block text-xs text-slate-600">
                Pagkatapos ng inyong kuwento, mag-aalok si Doc ng mga oras ({videoMin} minuto) at kayo ang pipili. Pagkatapos ng tawag, ipapadala niya ang sagot at
                e-reseta.
              </span>
            </span>
          </label>
        </fieldset>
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
              Naiintindihan ko na ang secretary ni Doc na unang magtatanong sa akin ay automated na sistema ng clinic, hindi si {doctor} mismo, at na ang aking
              mga sagot ay ipoproseso ng service provider ng clinic (Anthropic, sa labas ng Pilipinas) para lang sa konsultang ito. Ang assessment at reseta ay
              manggagaling lang kay {doctor}.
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
