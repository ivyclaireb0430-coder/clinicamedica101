import Link from "next/link";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { decrypt, decryptOptional } from "@/lib/crypto";
import { formatDateTime } from "@/lib/time";
import { consultCookieName, consultCookieValid, consultDoctorName, readPrescription } from "@/lib/consult/store";
import { verifyConsultMobile } from "../actions";
import { KonsultaShell } from "../Shell";
import { InstallApp } from "../InstallApp";
import { RememberConsult } from "../MyConsults";
import { ConsultChat, type ChatLine } from "./ConsultChat";
import { PaymentCard } from "./PaymentCard";
import { gcashDetails, isSettled, payFirst } from "@/lib/consult/payment";

export const metadata = { title: "Online konsulta · Clinica Medica 101", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function KonsultaSessionPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string; pay?: string }> }) {
  const { token } = await params;
  const { error, pay } = await searchParams;
  const session = await db.consultSession.findUnique({
    where: { token },
    include: { messages: { orderBy: { createdAt: "asc" } }, payments: { orderBy: { createdAt: "asc" } } },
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
  const [gcash, mustPayFirst] = await Promise.all([gcashDetails(), payFirst()]);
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
  const video =
    session.videoAt && videoUrl && ["ACTIVE", "SUBMITTED", "SENT"].includes(session.status) ? (
      <div className="card mb-3 space-y-2 border-sky-300 bg-sky-50 text-sm text-sky-950">
        <p className="font-semibold">📹 Video call kay {doctor}</p>
        <p>
          <b>{formatDateTime(session.videoAt)}</b>. Sa oras na iyon, pindutin ang button sa ibaba. Gumagana sa phone o laptop. Kung hihingi ng app, puwede ring
          buksan sa browser.
        </p>
        {videoLocked ? (
          <p className="rounded bg-amber-100 p-2 text-amber-950">
            Lalabas ang <b>Sumali sa video call</b> button kapag na-confirm na ang bayad para sa video call (tingnan ang Bayad sa GCash sa ibaba).
          </p>
        ) : (
          <a href={videoUrl} target="_blank" rel="noopener noreferrer" className="btn w-full">Sumali sa video call</a>
        )}
        <p className="text-xs text-slate-600">
          Humanap ng tahimik na lugar na may maayos na signal. Mas mainam pa rin ang personal na check-up sa clinic kung kaya ninyong pumunta.
        </p>
      </div>
    ) : null;
  const header = (
    <div className="card mb-3 flex items-center gap-3 p-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-sky-500 text-xl text-white" aria-hidden="true">🤖</span>
      <div className="min-w-0 text-sm">
        <p className="font-semibold">{doctor} AI</p>
        <p className="text-xs text-slate-500">Sinanay ni Doc mismo. Si {doctor} ang magbabasa ng usapan at magbibigay ng reseta.</p>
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
        <ConsultChat token={token} doctor={doctor} initial={lines} />
      </KonsultaShell>
    );
  }

  const rx = session.status === "SENT" ? readPrescription(session) : [];
  const note = session.status === "SENT" ? decryptOptional(session.doctorNoteEnc) : null;
  return (
    <KonsultaShell>
      <RememberConsult token={token} />
      {video}
      {session.status === "EMERGENCY" && (
        <div className="card mb-3 space-y-2 border-red-300 bg-red-50 text-red-900">
          <h1 className="text-lg font-bold">🚑 Pumunta po agad sa pinakamalapit na ER o tumawag sa 911</h1>
          <p className="text-sm">Hindi na po itutuloy ng AI assistant ang konsultang ito. Naabisuhan na si {doctor}.</p>
          <p className="text-sm">Crisis hotline (NCMH): 1553, 0917 899 8727, 0966 351 4518 (24 oras).</p>
        </div>
      )}
      {session.status === "SUBMITTED" && waitingForPayment && (
        <div className="card mb-3 space-y-1 text-center">
          <h1 className="text-lg font-bold">Isang hakbang na lang po 💳</h1>
          <p className="text-sm">
            Tapos na ang inyong kuwento. Babasahin ito ni {doctor} kapag na-confirm na ang bayad sa GCash sa ibaba. Makakatanggap kayo ng text o email kapag may
            sagot na siya.
          </p>
          <p className="text-xs text-slate-500">Kung lumala ang nararamdaman o may emergency, huwag nang hintayin: pumunta agad sa ER o tumawag sa 911.</p>
        </div>
      )}
      {session.status === "SUBMITTED" && !waitingForPayment && (
        <div className="card mb-3 space-y-1 text-center">
          <h1 className="text-lg font-bold">Naipadala na po kay {doctor} ✅</h1>
          <p className="text-sm">Babasahin niya ang inyong konsulta. Makakatanggap kayo ng text o email kapag may sagot na siya. Puwede nang isara ang page na ito.</p>
          <p className="text-xs text-slate-500">Kung lumala ang nararamdaman o may emergency, pumunta agad sa ER o tumawag sa 911.</p>
        </div>
      )}
      {session.status !== "SENT" && payments}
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
              <Link href={`/konsulta/${token}/reseta`} className="btn mt-2 w-full">Buksan / i-print ang e-Reseta</Link>
            </div>
          )}
          <p className="text-xs text-slate-500">Kung lumala ang nararamdaman, pumunta sa ER o tumawag sa 911. May tanong? Mag-message sa clinic.</p>
        </div>
      )}
      {session.status === "SENT" && payments}
      {session.status === "CLOSED" && (
        <div className="card mb-3 text-center text-sm">Sarado na po ang konsultang ito. <Link className="text-brand-700 underline" href="/konsulta">Magsimula ng bago</Link></div>
      )}
      <details className="card text-sm" open={session.status === "EMERGENCY"}>
        <summary className="cursor-pointer font-semibold">Ang inyong usapan</summary>
        <div className="mt-2 space-y-2">
          {lines.map((l, i) => (
            <p key={i} className={l.from === "patient" ? "text-right" : ""}>
              <span className="text-xs text-slate-500">{l.from === "patient" ? "Kayo" : l.from === "system" ? "Paalala" : l.from === "doctor" ? doctor : "AI assistant"}: </span>
              <span className="whitespace-pre-wrap">{l.text}</span>
            </p>
          ))}
        </div>
      </details>
    </KonsultaShell>
  );
}
