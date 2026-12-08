import Link from "next/link";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { decrypt, decryptOptional } from "@/lib/crypto";
import { formatDate, formatDateTime, formatTime } from "@/lib/time";
import { consultCookieName, consultCookieValid, consultDoctorName, isMessengerCall, pageMessengerUrl, readPrescription } from "@/lib/consult/store";
import { verifyConsultMobile } from "../actions";
import { KonsultaShell } from "../Shell";
import { InstallApp } from "../InstallApp";
import { RememberConsult } from "../MyConsults";
import { ConsultChat, type ChatLine } from "./ConsultChat";
import { PaymentCard } from "./PaymentCard";
import { consultFees, gcashDetails, isSettled, payFirst, peso } from "@/lib/consult/payment";
import { addConsultInfo, pickVideoTime, askOtherVideoTime, requestVideoUpgrade } from "../actions";
import { clinicHoursText, parseVideoOptions, videoCallMinutes, replyClockStart, replyDueFrom, replyPromiseText, replyTiming, videoEnd } from "@/lib/consult/schedule";

const VIDEO_NOTICES: Record<string, { tone: string; text: string }> = {
  ok: { tone: "bg-emerald-50 text-emerald-800", text: "Salamat po! Naka-book na ang video call. Nagpadala kami ng text o email na may petsa at oras." },
  gone: { tone: "bg-red-50 text-red-700", text: "Pasensya na po, hindi na bakante ang oras na iyon. Pumili ng iba, o sabihin kung kailan kayo puwede." },
  note: { tone: "bg-red-50 text-red-700", text: "Paki-sulat po kung anong araw at oras kayo puwede." },
  asked: { tone: "bg-emerald-50 text-emerald-800", text: "Salamat po! Naipadala na kay Doc." },
  upgrade: { tone: "bg-emerald-50 text-emerald-800", text: "Salamat po! Naabisuhan na si Doc na gusto ninyo ng video call." },
};

const ADD_NOTICES: Record<string, { tone: string; text: string }> = {
  ok: { tone: "bg-emerald-50 text-emerald-800", text: "Salamat po! Naipadala na kay Doc ang inyong idinagdag." },
  empty: { tone: "bg-red-50 text-red-700", text: "Mag-type po ng mensahe o pumili ng file." },
  long: { tone: "bg-red-50 text-red-700", text: "Hanggang 2,000 letra lang po bawat padala." },
  file: { tone: "bg-red-50 text-red-700", text: "Hindi po ma-upload ang file. Picture o PDF lang, hanggang 10 MB." },
  files: { tone: "bg-red-50 text-red-700", text: "Marami na pong file sa konsultang ito. Dalhin na lang po sa clinic ang iba." },
  limit: { tone: "bg-red-50 text-red-700", text: "Mahaba na po ang konsultang ito. Mag-message na lang po sa clinic." },
};

/** After sending to Doc: the patient can still add what they forgot, until Doc closes the konsulta. */
function AddInfo({ token, doctor, notice, answered }: { token: string; doctor: string; notice?: string; answered: boolean }) {
  const msg = notice ? ADD_NOTICES[notice] : undefined;
  return (
    <form action={addConsultInfo.bind(null, token)} className="card mb-3 space-y-2 text-sm" id="dagdag">
      <p className="font-semibold">📎 Mag-upload ng lab results, o {answered ? `may tanong pa kay ${doctor}?` : "magdagdag ng nakalimutan"}</p>
      <p className="text-xs text-slate-600">
        Diretso po ito kay {doctor}. {answered ? "Babasahin niya ito at sasagot kung kailangan." : "Babasahin niya ito kasama ng inyong kuwento."} Bukas ang
        konsulta hanggang isara ito ni {doctor}.
      </p>
      {msg && <p className={`rounded p-2 ${msg.tone}`}>{msg.text}</p>}
      <textarea className="input" name="text" rows={3} maxLength={2000} placeholder="Hal. Nakalimutan ko pong sabihin na may allergy ako sa…" />
      <label className="label" htmlFor="add-file">Lab result, x-ray o picture (Picture o PDF, hanggang 10 MB)</label>
      <input className="input text-sm" id="add-file" type="file" name="file" accept="image/*,application/pdf" />
      <button className="btn w-full">Ipadala kay Doc</button>
    </form>
  );
}

/** A chat-only konsulta can still become a video call (Owner, Dec 6 2026): the patient pays the difference via GCash. */
function VideoUpgrade({ token, doctor, addon, answered }: { token: string; doctor: string; addon: number; answered: boolean }) {
  return (
    <form action={requestVideoUpgrade.bind(null, token)} id="video" className="card mb-3 space-y-2 border-sky-200 bg-sky-50/60 text-sm text-sky-950">
      <p className="font-semibold">📹 Gusto ninyo bang makausap si {doctor} sa video call{answered ? "" : " sa halip na chat lang"}?</p>
      <p>
        Puwede pa pong lumipat. Mag-aalok si {doctor} ng mga bakanteng oras sa schedule niya, at <b>kayo ang pipili</b> ng puwede sa inyo.
        {addon > 0 ? (
          <>
            {" "}
            Dagdag na bayad: <b>{peso(addon)}</b> sa GCash.
          </>
        ) : null}
      </p>
      <button className="btn w-full">Gusto ko ng video call</button>
    </form>
  );
}

function ReplyWhen({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border border-brand-200 bg-brand-50/60 p-2 text-left text-sm">{children}</p>;
}

export const metadata = { title: "Online konsulta · Clinica Medica 101", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function KonsultaSessionPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string; pay?: string; video?: string; add?: string }> }) {
  const { token } = await params;
  const { error, pay, video: videoNotice, add } = await searchParams;
  const session = await db.consultSession.findUnique({
    where: { token },
    include: {
      messages: { orderBy: { createdAt: "asc" } },
      payments: { orderBy: { createdAt: "asc" } },
      files: { where: { byDoctor: true }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!session) {
    return (
      <KonsultaShell>
        <div className="card space-y-2 text-center">
          <h1 className="text-xl font-bold">Hindi makita ang konsultang ito</h1>
          <p className="text-sm">Paki-check po ang link, o <Link className="text-brand-700 underline" href="/konsulta">magsimula ng bago</Link>.</p>
        </div>
      </KonsultaShell>
    );
  }
  const doctor = await consultDoctorName();

  // A leaked or forwarded link alone is not enough: this browser must have started the consult or know the mobile number.
  if (!consultCookieValid(session.id, (await cookies()).get(consultCookieName(session.id))?.value)) {
    return (
      <KonsultaShell>
        <form action={verifyConsultMobile.bind(null, token)} className="card space-y-3">
          <h1 className="text-xl font-bold">Online konsulta</h1>
          <p className="text-sm">Para sa inyong privacy, i-type po ang mobile number na ginamit ninyo sa konsultang ito.</p>
          {error && <p className="rounded bg-red-50 p-2 text-sm text-red-700">Hindi po tugma ang mobile number.</p>}
          <input className="input" name="mobile" type="tel" required placeholder="0917 123 4567" autoComplete="tel" />
          <button className="btn w-full">Buksan</button>
        </form>
      </KonsultaShell>
    );
  }

  const lines: ChatLine[] = session.messages.map((m) => ({
    from: m.sender === "PATIENT" ? "patient" : m.sender === "SYSTEM" ? "system" : m.sender === "DOCTOR" ? "doctor" : "ai",
    text: decrypt(m.textEnc),
  }));
  const [gcash, mustPayFirst, timing, slotMinutes, fees] = await Promise.all([gcashDetails(), payFirst(), replyTiming(), videoCallMinutes(), consultFees()]);
  const now = new Date();
  const promise = replyPromiseText(timing.hours, timing.allHours);
  // Counted day and night: the clinic schedule does not matter for the reply time.
  const hoursText = timing.allHours ? "" : clinicHoursText(timing.rules);
  // When Doc's reply and e-reseta are due: counted in clinic hours from the payment confirmation (or the end of the video call).
  const clockStart = replyClockStart(session, session.payments, mustPayFirst);
  const replyDue = clockStart ? replyDueFrom(clockStart, timing) : null;
  const ifPaidNow = replyDueFrom(now, timing);
  const videoEndAt = videoEnd(session);
  const videoUpcoming = Boolean(videoEndAt && videoEndAt > now);
  const videoMinutes = session.videoAt && videoEndAt ? Math.round((videoEndAt.getTime() - session.videoAt.getTime()) / 60_000) : 0;
  const videoPayment = session.payments.find((p) => p.kind === "VIDEO");
  const videoLocked = mustPayFirst && !isSettled(videoPayment);
  const waitingForPayment = mustPayFirst && !isSettled(session.payments.find((p) => p.kind === "CHAT"));
  // No payment request during an emergency: the patient should go to the ER, not to GCash.
  const payments =
    session.status === "EMERGENCY" || session.status === "CLOSED" ? null : (
      <PaymentCard
        token={token}
        payments={session.payments}
        gcash={gcash}
        notice={pay}
        open={session.status !== "ACTIVE" || Boolean(videoPayment && !isSettled(videoPayment))}
        payFirst={mustPayFirst}
      />
    );
  const videoUrl = decryptOptional(session.videoUrlEnc);
  const videoOpen = ["ACTIVE", "SUBMITTED", "SENT"].includes(session.status);
  const messengerCall = isMessengerCall(session);
  const messengerName = decryptOptional(session.messengerNameEnc);
  const pageLink = messengerCall ? (videoUrl ?? pageMessengerUrl()) : null;
  const offered = parseVideoOptions(session.videoOptions).filter((d) => d > now);
  const videoMsg = videoNotice ? VIDEO_NOTICES[videoNotice] : undefined;
  const videoAsk =
    videoOpen && session.videoStatus === "PROPOSED" ? (
      <div id="video" className="card mb-3 space-y-3 border-sky-300 bg-sky-50 text-sm text-sky-950">
        <p className="font-semibold">📹 Gusto kayong makausap ni {doctor} sa {messengerCall ? "Messenger video call" : "video call"}</p>
        {videoMsg && <p className={`rounded p-2 ${videoMsg.tone}`}>{videoMsg.text}</p>}
        <p>
          Pumili po ng oras na <b>puwede kayo</b>. Kapag pumili kayo, saka pa lang ito mabo-book, at ite-text o ie-email namin ang petsa at oras. Oras sa
          Pilipinas, {slotMinutes} minuto bawat call.
        </p>
        {offered.length > 0 ? (
          <form action={pickVideoTime.bind(null, token)} className="space-y-2">
            {offered.map((d, i) => (
              <label key={d.toISOString()} className="flex items-center gap-3 rounded-lg border border-sky-200 bg-white p-3">
                <input type="radio" name="time" value={d.toISOString()} required defaultChecked={i === 0} />
                <span>
                  <b>{formatDate(d)}</b>
                  <br />
                  {formatTime(d)} – {formatTime(new Date(d.getTime() + slotMinutes * 60_000))}
                </span>
              </label>
            ))}
            <button className="btn w-full">Puwede ako sa oras na ito</button>
          </form>
        ) : (
          <p className="rounded bg-amber-100 p-2 text-amber-950">Lumipas na ang mga oras na inalok. Sabihin po sa ibaba kung kailan kayo puwede.</p>
        )}
        <details className="rounded-lg border border-sky-200 bg-white p-3" open={offered.length === 0 || videoNotice === "note"}>
          <summary className="cursor-pointer font-medium">Hindi ako puwede sa mga oras na ito</summary>
          <form action={askOtherVideoTime.bind(null, token)} className="mt-2 space-y-2">
            <label className="label" htmlFor="video-note">Kailan po kayo puwede? (araw at oras)</label>
            <textarea className="input" id="video-note" name="note" rows={2} required maxLength={500} placeholder="Hal. Huwebes o Biyernes, pagkatapos ng 5 PM" />
            <button className="btn-secondary w-full">Ipadala kay Doc</button>
          </form>
        </details>
      </div>
    ) : videoOpen && session.videoStatus === "DECLINED" ? (
      <div id="video" className="card mb-3 space-y-1 border-sky-300 bg-sky-50 text-sm text-sky-950">
        <p className="font-semibold">📹 Video call kay {doctor}</p>
        {videoMsg && <p className={`rounded p-2 ${videoMsg.tone}`}>{videoMsg.text}</p>}
        <p>Naipadala kay Doc kung kailan kayo puwede. Mag-aalok siya ng bagong oras, at ite-text o ie-email namin kayo.</p>
      </div>
    ) : null;
  const video =
    session.videoAt && (videoUrl || messengerCall) && videoOpen && session.videoStatus !== "PROPOSED" && session.videoStatus !== "DECLINED" ? (
      <div id="video" className="card mb-3 space-y-2 border-sky-300 bg-sky-50 text-sm text-sky-950">
        {videoMsg && <p className={`rounded p-2 ${videoMsg.tone}`}>{videoMsg.text}</p>}
        <p className="font-semibold">📹 Kumpirmado ang video call ninyo kay {doctor}</p>
        <div className="rounded-lg bg-white/70 p-2 text-center">
          <p className="text-xs uppercase tracking-wide text-sky-700">Petsa at oras</p>
          <p className="text-lg font-bold">{formatDate(session.videoAt)}</p>
          <p className="text-lg font-bold">
            {formatTime(session.videoAt)}
            {videoEndAt && <> – {formatTime(videoEndAt)}</>}
          </p>
          {videoMinutes > 0 && <p className="text-xs text-slate-600">{videoMinutes} minuto · oras sa Pilipinas</p>}
        </div>
        {messengerCall ? (
          <div className="space-y-1">
            <p>
              <b>Sa Messenger po ang video call.</b> Tatawagan kayo ni {doctor} sa Messenger sa oras na iyon
              {messengerName ? (
                <>
                  {" "}(pangalan sa Messenger: <b>{messengerName}</b>)
                </>
              ) : null}
              . Siguraduhing naka-login ang Messenger sa phone ninyo at naka-on ang notifications.
            </p>
            <p>
              Kapag may lumabas na <b>call request</b> o <b>&quot;Allow calls&quot;</b> mula sa Page sa chat, pindutin ang <b>Allow</b> para matawagan kayo. Puwede rin
              kayong tumawag sa Page sa oras ng call. Magte-text o email din kami ng paalala bago ang video call.
            </p>
          </div>
        ) : (
          <p>
            Sa oras na iyon, pindutin ang button sa ibaba. Gumagana sa phone o laptop. Kung hihingi ng app, puwede ring buksan sa browser. Magte-text o email
            din kami ng paalala bago ang video call.
          </p>
        )}
        {messengerCall && !videoLocked ? (
          pageLink && (
            <a href={pageLink} target="_blank" rel="noopener noreferrer" className="btn w-full">Buksan ang Messenger ng clinic</a>
          )
        ) : videoLocked ? (
          <p className="rounded bg-amber-100 p-2 text-amber-950">
            {messengerCall ? (
              <>Tatawagan kayo ni Doc sa Messenger kapag na-confirm na ang bayad para sa video call (tingnan ang Bayad sa GCash sa ibaba).</>
            ) : (
              <>Lalabas ang <b>Sumali sa video call</b> button kapag na-confirm na ang bayad para sa video call (tingnan ang Bayad sa GCash sa ibaba).</>
            )}
          </p>
        ) : (
          <a href={videoUrl ?? "#"} target="_blank" rel="noopener noreferrer" className="btn w-full">Sumali sa video call</a>
        )}
        {videoUpcoming && session.status !== "SENT" && (
          <p>Pagkatapos ng video call, ipapadala ni {doctor} dito ang kanyang sagot at e-reseta (kung kailangan), {promise} matapos ang call.</p>
        )}
        <p className="text-xs text-slate-600">
          Humanap ng tahimik na lugar na may maayos na signal. Hindi makakapunta sa oras na iyon? Mag-message o tumawag sa clinic para ma-reschedule. Mas
          mainam pa rin ang personal na check-up sa clinic kung kaya ninyong pumunta.
        </p>
      </div>
    ) : (
      videoAsk
    );
  const header = (
    <div className="card mb-3 flex items-center gap-3 p-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-sky-500 text-xl text-white" aria-hidden="true">🩺</span>
      <div className="min-w-0 text-sm">
        <p className="font-semibold">Konsulta kay {doctor}</p>
        <p className="text-xs text-slate-500">Sagutin po ang mga tanong ni Doc. Si {doctor} mismo ang magbabasa at magbibigay ng assessment at reseta.</p>
      </div>
    </div>
  );

  if (session.status === "ACTIVE") {
    return (
      <KonsultaShell>
        <RememberConsult token={token} />
        {video}
        {payments}
        {header}
        <ConsultChat token={token} doctor={doctor} initial={lines} fees={fees} />
      </KonsultaShell>
    );
  }

  const rx = session.status === "SENT" ? readPrescription(session) : [];
  // Owner, Dec 8 2026: Doc takes the history herself. She reads the chief complaint, sends follow-up questions, the patient answers,
  // as many rounds as needed, then she evaluates and sends the reseta. Only Doc closes the konsulta.
  const thread = session.messages.filter((m) => m.sender === "PATIENT" || m.sender === "DOCTOR");
  const lastPatientAt = thread.filter((m) => m.sender === "PATIENT").at(-1)?.createdAt ?? new Date(0);
  const openQuestions = (session.status === "SUBMITTED" || session.status === "SENT") ? thread.filter((m) => m.sender === "DOCTOR" && m.createdAt > lastPatientAt) : [];
  const docAsking = openQuestions.length > 0;
  const addMsg = add ? ADD_NOTICES[add] : undefined;
  const askCard = docAsking ? (
    <form action={addConsultInfo.bind(null, token)} id="tanong" className="card mb-3 space-y-2 border-2 border-amber-400 bg-amber-50 text-sm text-amber-950">
      <p className="text-base font-bold">{session.status === "SENT" ? `💬 May mensahe po si ${doctor}` : `❓ May tanong po si ${doctor}`}</p>
      {openQuestions.map((m) => (
        <div key={m.id} className="rounded-lg bg-white p-3">
          <p className="text-xs text-slate-500">{formatDateTime(m.createdAt)}</p>
          <p className="whitespace-pre-wrap text-slate-900">{decrypt(m.textEnc)}</p>
        </div>
      ))}
      {addMsg && <p className={`rounded p-2 ${addMsg.tone}`}>{addMsg.text}</p>}
      <label className="label" htmlFor="answer">Ang inyong sagot</label>
      <textarea className="input" id="answer" name="text" rows={4} maxLength={2000} placeholder="I-type po dito ang sagot…" />
      <label className="label" htmlFor="answer-file">May lab result o picture? (optional)</label>
      <input className="input text-sm" id="answer-file" type="file" name="file" accept="image/*,application/pdf" />
      <button className="btn w-full">Ipadala ang sagot kay Doc</button>
      <p className="text-xs">Babasahin ni {doctor} ang sagot ninyo. Kung may tanong pa siya, aabisuhan ulit kayo.</p>
    </form>
  ) : null;
  const talk =
    thread.length > 1 ? (
      <div className="card mb-3 space-y-2 text-sm">
        <p className="text-xs uppercase tracking-wide text-brand-700">💬 Usapan ninyo ni {doctor}</p>
        {thread.map((m) => (
          <div key={m.id} className={m.sender === "PATIENT" ? "flex justify-end" : "flex justify-start"}>
            <div className={`max-w-[85%] rounded-2xl px-3 py-2 ${m.sender === "PATIENT" ? "bg-sky-100" : "bg-emerald-100"}`}>
              <p className="text-[11px] text-slate-500">{m.sender === "PATIENT" ? "Kayo" : doctor} · {formatDateTime(m.createdAt)}</p>
              <p className="whitespace-pre-wrap">{decrypt(m.textEnc)}</p>
            </div>
          </div>
        ))}
      </div>
    ) : null;
  const note = session.status === "SENT" ? decryptOptional(session.doctorNoteEnc) : null;
  return (
    <KonsultaShell>
      <RememberConsult token={token} />
      {askCard}
      {/* Not paid yet: the payment comes first, the booked call below it. */}
      {!(session.status === "SUBMITTED" && waitingForPayment) && video}
      {session.status === "EMERGENCY" && (
        <div className="card mb-3 space-y-2 border-red-300 bg-red-50 text-red-900">
          <h1 className="text-lg font-bold">🚑 Pumunta po agad sa pinakamalapit na ER o tumawag sa 911</h1>
          <p className="text-sm">Hindi na po itutuloy online ang konsultang ito. Naabisuhan na si {doctor}.</p>
          <p className="text-sm">Crisis hotline (NCMH): 1553, 0917 899 8727, 0966 351 4518 (24 oras).</p>
        </div>
      )}
      {session.status === "SUBMITTED" && waitingForPayment && (
        <div className="card mb-3 space-y-1 text-center">
          <h1 className="text-lg font-bold">Huling hakbang: magbayad sa GCash 💳</h1>
          <p className="text-sm">
            Natanggap na po ang inyong konsulta. Magbayad sa GCash sa ibaba at i-upload ang screenshot. Ite-text namin kayo kapag may sagot na si {doctor}.
          </p>
          <ReplyWhen>
            ⏰ Ie-evaluate muna ni {doctor} ang inyong kaso. Mada-download ninyo <b>dito</b> ang kanyang sagot at e-reseta (kung kailangan) <b>{promise}</b>{" "}
            matapos ma-confirm ang bayad. Halimbawa, kung ma-confirm ngayon: bago mag-<b>{formatDateTime(ifPaidNow)}</b>. Pinakamatagal na po iyan: madalas
            mas maaga pa, at maaaring may itanong muna si Doc sa inyo dito.
            {hoursText && <span className="block text-xs text-slate-600">Oras ng clinic: {hoursText}. May face-to-face na pasyente rin si Doc sa clinic, kaya sa mga oras na ito siya sumasagot.</span>}
          </ReplyWhen>
          <p className="text-xs text-slate-500">Kung lumala ang nararamdaman o may emergency, huwag nang hintayin: pumunta agad sa ER o tumawag sa 911.</p>
        </div>
      )}
      {session.status === "SUBMITTED" && !waitingForPayment && (
        <div className="card mb-3 space-y-1 text-center">
          <h1 className="text-lg font-bold">Naipadala na po kay {doctor} ✅</h1>
          <p className="text-sm">Babasahin niya ang inyong kuwento. Kung may itanong pa siya, ite-text o ie-email namin kayo para sumagot dito. Puwede nang isara ang page na ito.</p>
          {replyDue && (
            <ReplyWhen>
              {replyDue > now ? (
                <>
                  ⏰ Ie-evaluate ni {doctor} ang inyong kaso. Mada-download ninyo dito ang sagot at e-reseta (kung kailangan){" "}
                  {videoUpcoming ? "pagkatapos ng video call, " : ""}bago mag-<b className="whitespace-nowrap">{formatDateTime(replyDue)}</b> (pinakamatagal na iyan,
                  puwedeng mas maaga). Kung may itanong si Doc, lalabas ito dito at ite-text namin kayo.
                </>
              ) : (
                <>⏰ Pasensya na po, medyo natatagalan si {doctor} ngayon. Sasagutin pa rin niya ang inyong konsulta. Kung nag-aalala, tumawag o mag-message sa clinic.</>
              )}
              {hoursText && <span className="block text-xs text-slate-600">Sumasagot si Doc {promise} ({hoursText}).</span>}
            </ReplyWhen>
          )}
          <p className="text-xs text-slate-500">Kung lumala ang nararamdaman o may emergency, pumunta agad sa ER o tumawag sa 911.</p>
        </div>
      )}
      {session.status === "SUBMITTED" && payments}
      {session.status === "SUBMITTED" && talk}
      {session.status === "SUBMITTED" && waitingForPayment && video}
      {(session.status === "SUBMITTED" || session.status === "SENT") && session.wantsVideo && !session.videoStatus && (
        <div id="video" className="card mb-3 space-y-2 border-sky-200 bg-sky-50 text-sm text-sky-950">
          {videoMsg && <p className={`rounded p-2 ${videoMsg.tone}`}>{videoMsg.text}</p>}
          <p>📹 Pinili ninyo ang video call. Magbibigay si {doctor} ng mga oras na puwede siya; aabisuhan kayo, at dito kayo pipili ng oras.</p>
        </div>
      )}
      {session.status === "SUBMITTED" && !session.wantsVideo && !session.videoStatus && (
        <VideoUpgrade token={token} doctor={doctor} addon={fees.videoAddon} answered={false} />
      )}
      {session.status === "SUBMITTED" && !docAsking && <AddInfo token={token} doctor={doctor} notice={add} answered={false} />}
      {session.status !== "SENT" && session.status !== "SUBMITTED" && payments}
      {session.status === "SUBMITTED" && <InstallApp compact />}
      {session.status === "SENT" && (
        <div className="card mb-3 space-y-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-brand-700">Sagot ni {doctor}</p>
            {session.sentAt && <p className="text-xs text-slate-500">{formatDateTime(session.sentAt)}</p>}
          </div>
          {note && <p className="whitespace-pre-wrap text-sm">{note}</p>}
          {session.needsVisit && (
            <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              <p className="font-semibold">🏥 Kailangan po kayong makita ni {doctor} sa clinic</p>
              <p>Para sa physical examination, hindi po ito matatapos online. Pumili po ng oras para sa inyong pagbisita.</p>
              <Link href="/start/consultation" className="btn w-full">Mag-book sa clinic</Link>
            </div>
          )}
          {session.files.length > 0 && (
            <div className="rounded-lg border border-brand-200 bg-brand-50/60 p-3">
              <p className="mb-1 font-semibold">℞ Reseta ni {doctor}</p>
              <div className="space-y-2">
                {session.files.map((f, i) => (
                  <a key={f.id} href={`/konsulta/${token}/file/${f.id}`} className="btn w-full">
                    ⬇️ I-download ang reseta{session.files.length > 1 ? ` ${i + 1}` : ""}
                  </a>
                ))}
              </div>
            </div>
          )}
          {rx.length > 0 && (
            <div className="rounded-lg border border-brand-200 bg-brand-50/60 p-3">
              <p className="mb-1 font-semibold">℞ e-Reseta</p>
              <ol className="list-decimal space-y-1 pl-5 text-sm">
                {rx.map((r, i) => (
                  <li key={i}>
                    <b>{r.drug}</b> {r.form} {r.qty && <>· #{r.qty}</>}
                    <br />
                    <span className="text-slate-700">Sig: {r.sig}</span>
                  </li>
                ))}
              </ol>
              <Link href={`/konsulta/${token}/reseta`} className="btn mt-2 w-full">⬇️ I-download / i-print ang e-Reseta</Link>
            </div>
          )}
          <p className="text-xs text-slate-500">Kung lumala ang nararamdaman, pumunta sa ER o tumawag sa 911. May tanong? Mag-message sa clinic.</p>
        </div>
      )}
      {session.status === "SENT" && talk}
      {session.status === "SENT" && !docAsking && <AddInfo token={token} doctor={doctor} notice={add} answered />}
      {session.status === "SENT" && !session.wantsVideo && !session.videoStatus && (
        <VideoUpgrade token={token} doctor={doctor} addon={fees.videoAddon} answered />
      )}
      {session.status === "SENT" && payments}
      {session.status === "CLOSED" && (
        <div className="card mb-3 text-center text-sm">
          Isinara na po ni {doctor} ang konsultang ito. Para sa bagong concern, <Link className="text-brand-700 underline" href="/konsulta">magsimula ng bago</Link> o mag-message sa clinic.
        </div>
      )}
      {(session.status === "EMERGENCY" || session.status === "CLOSED") && <details className="card text-sm" open={session.status === "EMERGENCY"}>
        <summary className="cursor-pointer font-semibold">Ang inyong usapan</summary>
        <div className="mt-2 space-y-2">
          {lines.map((l, i) => (
            <p key={i} className={l.from === "patient" ? "text-right" : ""}>
              <span className="text-xs text-slate-500">{l.from === "patient" ? "Kayo" : l.from === "system" ? "Paalala" : l.from === "doctor" ? doctor : "Tanong"}: </span>
              <span className="whitespace-pre-wrap">{l.text}</span>
            </p>
          ))}
        </div>
      </details>}
    </KonsultaShell>
  );
}
