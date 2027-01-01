import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { decrypt, decryptOptional } from "@/lib/crypto";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import { formatDate, formatDateTime, formatTime, manilaTimeString, manilaToUtc, todayManila } from "@/lib/time";
import { parseVideoOptions, replyClockStart, replyDueFrom, replyPromiseText, replyTiming, videoEnd, videoSlotDays } from "@/lib/consult/schedule";
import { getSetting } from "@/lib/settings";
import { ageFromBirthDate } from "@/lib/consult/ai";
import { canMessengerCall, CONSULT_STATUS_LABELS, consultDoctorName, defaultVideoKind, isMessengerCall, pageMessengerUrl, readPrescription, readSummary, VIDEO_KINDS, VIDEO_LABELS } from "@/lib/consult/store";
import { BackLink, PageHeader } from "@/components/ui";
import { markInfoSeen, sendFollowUp, askPatient, cancelVideoCall, closeConsult, proposeVideoCall, uploadReseta, openConsultChart } from "../actions";
import { DoctorReplyForm } from "./DoctorReplyForm";
import { CopyText } from "@/components/CopyText";

const RESETA_NOTICES: Record<string, { tone: string; text: string }> = {
  sent: { tone: "bg-emerald-50 text-emerald-800", text: "✓ Naipadala ang reseta. Naabisuhan ang pasyente." },
  nonotice: { tone: "bg-amber-50 text-amber-900", text: "Naipadala ang reseta, pero hindi naipadala ang text o email sa pasyente." },
  nofile: { tone: "bg-red-50 text-red-700", text: "Pumili po ng picture o PDF ng reseta." },
  type: { tone: "bg-red-50 text-red-700", text: "Picture (JPG, PNG, HEIC) o PDF lang po, hanggang 10 MB." },
  unpaid: { tone: "bg-red-50 text-red-700", text: "Hindi pa kumpirmado ang bayad. I-confirm muna ang GCash (o gawing libre)." },
  closed: { tone: "bg-red-50 text-red-700", text: "Sarado na ang konsultang ito." },
};
import { ConsultPaymentRow } from "@/components/ConsultPaymentRow";
import { consultFees, isSettled, payFirst, peso } from "@/lib/consult/payment";

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <p className="font-medium">{title}</p>
      <ul className="list-disc pl-5">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
    </div>
  );
}

function Field({ title, text }: { title: string; text: string }) {
  if (!text) return null;
  return (
    <div>
      <p className="font-medium">{title}</p>
      <p className="whitespace-pre-wrap">{text}</p>
    </div>
  );
}

const VIDEO_NOTICES: Record<string, string> = {
  invalid: "Paki-check ang petsa at oras ng video call.",
  past: "Lumipas na ang oras na iyon. Pumili ng oras ngayon o mamaya.",
  link: "Hindi tama ang link. Dapat nagsisimula sa https://",
  nolink: "Wala pang naka-save na link para diyan. Ilagay muna sa More → Online konsulta settings, o pumili ng Jitsi.",
  "notify-failed": "Naka-schedule na, pero hindi naipadala ang abiso. Tawagan o i-text ang pasyente.",
  overlap: "Nagpapatong ang mga oras na inalok. Pumili ng magkakahiwalay na oras.",
  nomessenger: "Walang Messenger chat ang pasyenteng ito sa Page, kaya hindi siya matatawagan doon. Pumili ng Zoom, Meet o Jitsi.",
  taken: "May naka-book na sa oras na iyon (face-to-face na pasyente, Google Calendar, o ibang video call). Pumili ng ibang oras.",
};

export default async function ConsultDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ video?: string; followup?: string; reseta?: string; ask?: string }> }) {
  const user = await requirePermission("consult:review");
  const { id } = await params;
  const { video, followup, reseta, ask } = await searchParams;
  const s = await db.consultSession.findUnique({
    where: { id },
    include: { messages: { orderBy: { createdAt: "asc" } }, files: { orderBy: { createdAt: "asc" } }, payments: { orderBy: { createdAt: "asc" } },
      lead: { select: { conversation: { select: { id: true, psid: true } } } },
    },
  });
  if (!s) notFound();
  await audit({ userId: user.id, action: "VIEW", entity: "ConsultSession", entityId: id });
  const doctor = await consultDoctorName();
  const summary = readSummary(s);
  const rx = readPrescription(s);
  const talk = s.messages.filter((m) => m.sender === "PATIENT" || m.sender === "DOCTOR");
  const awaitingAnswer = talk.at(-1)?.sender === "DOCTOR";
  const age = ageFromBirthDate(s.birthDate, todayManila());
  const draft = decryptOptional(s.draftNoteEnc);
  const sentNote = decryptOptional(s.doctorNoteEnc);
  const canReply = s.status === "SUBMITTED" || s.status === "EMERGENCY";
  const [mustPayFirst, fees] = await Promise.all([payFirst(), consultFees()]);
  const chatPayment = s.payments.find((p) => p.kind === "CHAT");
  const replyLocked = canReply && s.status !== "EMERGENCY" && mustPayFirst && !isSettled(chatPayment);
  const videoUrl = decryptOptional(s.videoUrlEnc);
  const canVideo = s.status === "ACTIVE" || s.status === "SUBMITTED" || s.status === "SENT";
  const [meetLink, zoomLink, videoPref] = await Promise.all([getSetting("consultMeetLink"), getSetting("consultZoomLink"), getSetting("consultVideoDefault")]);
  const conversation = s.lead?.conversation ?? null;
  const hasMessenger = canMessengerCall(conversation);
  const startKind = defaultVideoKind(videoPref, { meetLink, zoomLink, messenger: hasMessenger });
  const messengerCall = isMessengerCall(s);
  const messengerName = decryptOptional(s.messengerNameEnc);
  const nextHour = new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000);
  const [slots, timing] = await Promise.all([
    canVideo && s.videoStatus !== "CONFIRMED" ? videoSlotDays({ excludeSessionId: s.id }) : Promise.resolve({ minutes: 0, days: [] }),
    replyTiming(),
  ]);
  const clockStart = replyClockStart(s, s.payments, mustPayFirst);
  const replyDue = clockStart ? replyDueFrom(clockStart, timing) : null;
  const videoEndAt = videoEnd(s);
  const offered = parseVideoOptions(s.videoOptions);
  const patientVideoNote = decryptOptional(s.videoNoteEnc);

  return (
    <>
      <BackLink href="/consults" label="Online konsulta" />
      <PageHeader
        title={`${s.firstName} ${s.lastName ?? ""}`.trim()}
        subtitle={`${age ?? "?"} y/o · ${s.sex?.toLowerCase() ?? "?"} · ${CONSULT_STATUS_LABELS[s.status] ?? s.status}`}
        action={
          <div className="flex gap-2">
            {s.leadId && <Link className="btn-secondary" href={`/leads/${s.leadId}`}>Lead</Link>}
            {s.patientId ? (
              <Link className="btn-secondary" href={`/patients/${s.patientId}?tab=chart`}>📁 Chart</Link>
            ) : (
              s.leadId && (s.status === "SENT" || s.status === "CLOSED") && (
                <form action={openConsultChart.bind(null, s.id)}>
                  <button className="btn-secondary">📁 Gumawa ng chart</button>
                </form>
              )
            )}
          </div>
        }
      />

      {s.status === "EMERGENCY" && (
        <p className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          ⚠️ Posibleng emergency ({s.emergencyAt ? formatDateTime(s.emergencyAt) : ""}). Sinabihan na ang pasyente na pumunta sa ER o tumawag sa 911, at tumigil
          na ang AI. Tawagan ang pasyente kung kailangan: <a className="underline" href={`tel:${s.mobile}`}>{s.mobile}</a>.
        </p>
      )}

      {s.videoStatus === "CONFIRMED" && s.videoAt && messengerCall && videoEndAt && videoEndAt > new Date() && ["SUBMITTED", "SENT"].includes(s.status) && (
        // Owner, Dec 8 2026: one button when it's time to call the patient on Messenger.
        <section id="tawag" className="card mb-3 space-y-2 border-sky-300 bg-sky-50 text-sm text-sky-950">
          <p className="font-semibold">
            📹 Video call sa Messenger: <b>{formatDateTime(s.videoAt)}</b>
            {videoEndAt && <> – {formatTime(videoEndAt)}</>}
          </p>
          {messengerName && (
            <p className="flex flex-wrap items-center gap-2">
              👤 Pangalan sa Messenger: <b className="select-all">{messengerName}</b> <CopyText text={messengerName} />
            </p>
          )}
          <a className="btn w-full py-3 text-base" href="https://business.facebook.com/latest/inbox/messenger" target="_blank" rel="noopener noreferrer">
            📹 Tawagan sa Messenger
          </a>
          <p className="muted">
            Bubukas ang Messenger inbox ng Page (sa phone: ang Meta Business Suite app). Hanapin ang pangalan ng pasyente, buksan ang chat, at pindutin ang video
            call icon. Hindi pinapayagan ng Messenger na direktang tumawag mula sa ibang app, kaya isang pindot pa sa loob ng Messenger.
          </p>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <section className="card space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">AI summary para kay Doc</h2>
              <span className="badge bg-violet-100 text-violet-800">AI draft, i-verify</span>
            </div>
            {!summary ? (
              <p className="muted">Walang AI summary (hindi pa naipapadala, o hindi sumagot ang AI). Basahin ang buong usapan.</p>
            ) : (
              <>
                <Field title="Chief complaint" text={summary.chiefComplaint} />
                <Field title="History of present illness" text={summary.historyOfPresentIllness} />
                <List title="Pertinent positives" items={summary.pertinentPositives} />
                <List title="Pertinent negatives" items={summary.pertinentNegatives} />
                <Field title="Past history" text={summary.pastHistory} />
                <Field title="Medications & supplements" text={summary.medicationsAndSupplements} />
                <Field title="Allergies" text={summary.allergies} />
                <Field title="Family & social" text={summary.familyAndSocial} />
                {summary.redFlags.length > 0 && (
                  <div className="rounded-lg bg-red-50 p-2 text-red-900"><List title="⚠️ Red flags" items={summary.redFlags} /></div>
                )}
                <div className="rounded-lg bg-violet-50 p-2">
                  <List title="Possible assessments (suggestion lang)" items={summary.possibleAssessments} />
                  <Field title="Suggested plan (suggestion lang)" text={summary.suggestedPlan} />
                </div>
                <List title="Puwede pang itanong" items={summary.questionsToClarify} />
                {summary.recommendInPerson && <p className="rounded bg-amber-50 p-2 text-amber-900">AI suggestion: kailangan ng in-clinic visit bago mag-treatment.</p>}
              </>
            )}
          </section>

          {s.files.some((f) => !f.byDoctor) && (
            <section className="card text-sm">
              <h2 className="mb-2 font-semibold">Files mula sa pasyente</h2>
              <ul className="space-y-1">
                {s.files.filter((f) => !f.byDoctor).map((f) => (
                  <li key={f.id}>
                    <a className="text-brand-700 underline" href={`/api/consult-files/${f.id}`} target="_blank">📎 {decrypt(f.filenameEnc)}</a>
                    <span className="muted"> · {Math.round(f.size / 1024)} KB</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {s.newInfoAt && (
            <section className="card space-y-2 border-amber-300 bg-amber-50 text-sm text-amber-950">
              <p>
                📝 <b>May sagot o idinagdag ang pasyente</b> ({formatDateTime(s.newInfoAt)}). Basahin ang mga may &quot;Dagdag&quot; sa usapan sa ibaba.
              </p>
              {(s.status === "SENT" || s.status === "SUBMITTED") && (
                <form action={markInfoSeen.bind(null, s.id)}>
                  <button className="btn-secondary">Nabasa ko na, walang isasagot</button>
                </form>
              )}
            </section>
          )}

          <section className="card text-sm">
            <h2 className="mb-2 font-semibold">Buong usapan</h2>
            <div className="max-h-[60vh] space-y-2 overflow-y-auto">
              {s.messages.map((m) => {
                const added = m.sender === "PATIENT" && s.submittedAt && m.createdAt > s.submittedAt;
                return (
                <div key={m.id} className={m.sender === "PATIENT" ? "flex justify-end" : "flex justify-start"}>
                  <div
                    className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 ${
                      m.sender === "PATIENT" ? "bg-sky-100" : m.sender === "SYSTEM" ? "bg-red-50 text-red-900" : m.sender === "DOCTOR" ? "bg-emerald-100" : "bg-slate-100"
                    } ${added ? "ring-2 ring-amber-400" : ""}`}
                  >
                    <p className="text-[11px] text-slate-500">
                      {added && <b className="text-amber-700">Dagdag · </b>}
                      {m.sender === "PATIENT" ? "Pasyente" : m.sender === "SYSTEM" ? "Emergency notice" : m.sender === "DOCTOR" ? doctor : "AI assistant"} · {formatDateTime(m.createdAt)}
                    </p>
                    {decrypt(m.textEnc)}
                  </div>
                </div>
                );
              })}
            </div>
          </section>
        </div>

        <div className="space-y-4">
          {s.payments.length > 0 && (
            <section className="card space-y-2 text-sm">
              <h2 className="font-semibold">💳 Bayad sa GCash</h2>
              {s.payments.map((p) => (
                <ConsultPaymentRow key={p.id} p={p} back={`/consults/${s.id}`} canWrite={can(user.role, "billing:write")} canWaive />
              ))}
            </section>
          )}
          {s.status === "SUBMITTED" && (
            <form action={askPatient.bind(null, s.id)} id="tanong" className="card space-y-2 border-2 border-amber-300 text-sm">
              <h2 className="font-semibold">❓ Magtanong pa sa pasyente (history)</h2>
              {ask === "sent" && <p className="rounded bg-emerald-50 p-2 text-emerald-800">✓ Naipadala ang tanong. Naabisuhan ang pasyente; babalik dito ang sagot niya.</p>}
              {ask === "nonotice" && <p className="rounded bg-amber-50 p-2 text-amber-900">Naipadala ang tanong sa konsulta page, pero hindi naipadala ang text o email. Mag-message sa pasyente.</p>}
              {awaitingAnswer && <p className="rounded bg-sky-50 p-2 text-sky-900">⏳ Hinihintay pa ang sagot ng pasyente sa huling tanong ninyo. Puwede pa rin kayong magdagdag ng tanong.</p>}
              <p className="muted">
                Makikita ito ng pasyente sa konsulta page niya at ite-text o ie-email siya. Ilang beses man, puwedeng magtanong. Kapag kumpleto na, i-upload
                ang reseta o isulat ang sagot sa ibaba.
              </p>
              <textarea className="input" name="question" rows={4} required maxLength={2000} placeholder={"Hal.\n1. Ilang araw na po ang lagnat, at gaano kataas?\n2. May iniinom po ba kayong gamot ngayon?\n3. May allergy po ba kayo sa gamot?"} />
              <button className="btn">Ipadala ang tanong</button>
            </form>
          )}

          {(s.status === "SUBMITTED" || s.status === "SENT") && (
            // Owner, Dec 8 2026: one obvious button for Doc to upload her reseta (photo or PDF) for the patient to download.
            <form id="reseta" action={uploadReseta.bind(null, s.id)} className="card space-y-2 border-brand-300 bg-brand-50/50 text-sm">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold">📷 I-upload ang reseta</h2>
                <Link href={`/rx?consult=${s.id}`} className="btn-secondary text-xs">℞ Gumawa ng printable na reseta</Link>
              </div>
              {reseta && RESETA_NOTICES[reseta] && <p className={`rounded p-2 ${RESETA_NOTICES[reseta].tone}`}>{RESETA_NOTICES[reseta].text}</p>}
              {s.files.some((f) => f.byDoctor) && (
                <ul className="space-y-1">
                  {s.files.filter((f) => f.byDoctor).map((f) => (
                    <li key={f.id}>
                      ✅ <a className="text-brand-700 underline" href={`/api/consult-files/${f.id}`} target="_blank">{decrypt(f.filenameEnc)}</a>
                      <span className="muted"> · naipadala {formatDateTime(f.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="muted">
                Kunan ng picture ang reseta o pumili ng PDF. Mada-download ito ng pasyente sa kanyang konsulta page, at ite-text namin siya.
                {s.status === "SUBMITTED" ? " Ipapadala rin ito bilang inyong sagot." : ""}
              </p>
              <input className="input" type="file" name="file" required accept="image/*,application/pdf" aria-label="Reseta (picture o PDF)" />
              <textarea className="input" name="note" rows={2} maxLength={2000} placeholder="Maikling mensahe (optional), hal. Inumin po pagkatapos kumain." />
              <button className="btn w-full py-3 text-base">📤 I-upload at ipadala sa pasyente</button>
            </form>
          )}
          {canReply ? (
            <section className="card space-y-3 text-sm">
              <h2 className="font-semibold">Sagot ni {doctor}</h2>
              {replyLocked && (
                <p className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-amber-900">
                  Hindi pa kumpirmado ang bayad. Puwede ninyong basahin at ihanda ang sagot, pero maipapadala lang ito kapag na-confirm na ang GCash (o ginawang libre).
                </p>
              )}
              {!replyLocked && !isSettled(chatPayment) && s.status !== "EMERGENCY" && (
                <p className="rounded-lg bg-amber-50 p-2 text-amber-900">Paalala: hindi pa kumpirmado ang bayad sa GCash ng konsultang ito.</p>
              )}
              {replyDue && (
                <p className={`rounded-lg p-2 ${replyDue < new Date() ? "bg-red-50 text-red-800" : "bg-sky-50 text-sky-900"}`}>
                  ⏰ Sinabihan ang pasyente na darating ang sagot at e-reseta bago mag-<b>{formatDateTime(replyDue)}</b> ({replyPromiseText(timing.hours, timing.allHours)}
                  {s.videoAt ? " matapos ang video call" : " matapos ma-confirm ang bayad"}).{replyDue < new Date() ? " Lampas na po ito." : ""}
                </p>
              )}
              <p className="muted">
                Ito lang ang makikita ng pasyente, pagkatapos ninyong pindutin ang <b>Approve &amp; ipadala</b>. Ang AI summary sa kaliwa ay para sa inyo lang.
              </p>
              <DoctorReplyForm id={s.id} draft={draft ?? ""} suggestVisit={Boolean(summary?.recommendInPerson)} />
            </section>
          ) : s.status === "SENT" ? (
            <section className="card space-y-2 text-sm">
              <h2 className="font-semibold">Naipadala ({s.sentAt ? formatDateTime(s.sentAt) : ""})</h2>
              <p className="whitespace-pre-wrap">{sentNote}</p>
              {s.needsVisit && <p className="rounded bg-amber-50 p-2 text-amber-900">🏥 Pinapupunta sa clinic para sa physical exam.</p>}
              {rx.length > 0 && (
                <>
                  <ol className="list-decimal pl-5">{rx.map((r, i) => <li key={i}><b>{r.drug}</b> {r.form} {r.qty && `#${r.qty}`} · Sig: {r.sig}</li>)}</ol>
                  <div className="flex flex-wrap gap-2">
                    <Link className="btn-secondary" href={`/consults/${s.id}/reseta`}>Tingnan ang e-Reseta</Link>
                    <Link className="btn-secondary" href={`/consults/${s.id}/reseta?pirma=wala`}>Walang pirma (pang-clinic)</Link>
                  </div>
                </>
              )}
              {draft && sentNote && draft.trim() !== sentNote.trim() && can(user.role, "consult:train") && (
                <Link className="btn-secondary w-full" href={`/consults/train?from=${s.id}`}>🎓 Turuan ang AI mula sa edit ko</Link>
              )}
            </section>
          ) : s.status === "ACTIVE" ? (
            <section className="card text-sm">Kausap pa ng pasyente ang AI. Lalabas ito sa &quot;Para kay Doc&quot; kapag pinindot niya ang &quot;Ipadala kay Doc&quot;.</section>
          ) : null}

          {canVideo && (
            <section className="card space-y-2 text-sm">
              <h2 className="font-semibold">📹 Video call</h2>
              {s.wantsVideo && !s.videoStatus && (
                <p className="rounded-lg bg-sky-50 p-2 text-sky-900">Pinili ng pasyente ang <b>video call</b>. Mag-alok ng mga oras sa ibaba.</p>
              )}
              {video?.startsWith("sent-") && <p className="rounded bg-emerald-50 p-2 text-emerald-800">✓ Naabisuhan ang pasyente ({video.slice(5)}).</p>}
              {video && VIDEO_NOTICES[video] && <p className="rounded bg-red-50 p-2 text-red-700">{VIDEO_NOTICES[video]}</p>}
              {s.videoStatus === "CONFIRMED" && s.videoAt && (videoUrl || messengerCall) ? (
                <>
                  <p className="rounded bg-emerald-50 p-2 text-emerald-900">
                    ✅ Pumayag ang pasyente: <b>{formatDateTime(s.videoAt)}</b>
                    {videoEndAt && <> – <b>{formatTime(videoEndAt)}</b></>}
                    {messengerCall && <> · sa <b>Messenger</b></>}
                  </p>
                  {messengerName && (
                    <p className="rounded bg-sky-50 p-2 text-sky-950">
                      👤 Pangalan sa Messenger: <b className="select-all">{messengerName}</b>
                    </p>
                  )}
                  {messengerCall && (
                    <div className="rounded-lg border border-sky-200 bg-sky-50 p-2 text-sky-950">
                      <p className="font-semibold">Paano tumawag sa Messenger</p>
                      <ol className="list-decimal pl-5">
                        <li>Sa oras ng call, buksan ang chat ng pasyente bilang Page (Meta Business Suite o Facebook Page app sa phone).</li>
                        <li>Pindutin ang video call icon. Kung hindi pa siya pumapayag tumanggap ng tawag, magpadala muna ng call request at hintaying i-tap niya ang Allow.</li>
                        <li>Puwede ring ang pasyente ang tumawag sa Page: nasabihan na siya.</li>
                      </ol>
                      <p className="muted mt-1">Kailangang naka-on ang <b>Receive and make calls</b> sa Page settings.</p>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {messengerCall ? (
                      <>
                        <a className="btn" href="https://business.facebook.com/latest/inbox/messenger" target="_blank" rel="noopener noreferrer">Buksan ang inbox ng Page</a>
                        {conversation && <Link className="btn-secondary" href={`/inbox/${conversation.id}`}>Chat sa app</Link>}
                      </>
                    ) : (
                      <a className="btn" href={videoUrl ?? "#"} target="_blank" rel="noopener noreferrer">Simulan / sumali</a>
                    )}
                    <form action={cancelVideoCall.bind(null, s.id)}>
                      <button className="btn-secondary">I-cancel</button>
                    </form>
                  </div>
                  <p className="muted">
                    Nakaharang ang oras na ito sa Calendar, kaya walang face-to-face na booking na sasabay. May paalala sa pasyente mga 1 oras bago ang call. Para
                    baguhin ang oras, i-cancel at mag-alok ulit.
                  </p>
                </>
              ) : s.videoStatus === "PROPOSED" ? (
                <>
                  <p className="rounded bg-amber-50 p-2 text-amber-900">
                    ⏳ Hinihintay pumili ang pasyente sa mga oras na inalok ninyo{s.videoKind && VIDEO_LABELS[s.videoKind as keyof typeof VIDEO_LABELS] ? <> ({VIDEO_LABELS[s.videoKind as keyof typeof VIDEO_LABELS]})</> : null}:
                  </p>
                  <ul className="list-disc pl-5">
                    {offered.map((d) => (
                      <li key={d.toISOString()}>
                        {formatDateTime(d)} – {formatTime(new Date(d.getTime() + slots.minutes * 60_000))}
                      </li>
                    ))}
                  </ul>
                  <p className="muted">
                    Naka-hold ang mga oras na ito sa Calendar habang naghihintay. Kapag pumili na ang pasyente, iyon lang ang mabo-book at mare-release ang iba.
                    Ie-email kayo kapag sumagot siya.
                  </p>
                  <form action={cancelVideoCall.bind(null, s.id)}>
                    <button className="btn-secondary">Bawiin ang alok</button>
                  </form>
                </>
              ) : (
                <form action={proposeVideoCall.bind(null, s.id)} className="space-y-2">
                  {s.videoStatus === "DECLINED" && (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-amber-950">
                      <p className="font-semibold">Hindi puwede ang pasyente sa mga inalok na oras.</p>
                      {patientVideoNote && <p className="whitespace-pre-wrap">Sabi niya: &quot;{patientVideoNote}&quot;</p>}
                      <p>Mag-alok ng ibang oras sa ibaba.</p>
                    </div>
                  )}
                  <p className="muted">
                    Para sa pasyenteng malayo at hindi makakapunta sa clinic. Hindi nito napapalitan ang physical exam. Dapat payag kayong dalawa: mag-alok ng hanggang 3
                    oras, pipili ang pasyente sa konsulta page niya (o sasabihin kung kailan siya puwede). Kapag pumili na siya, saka lang ito mabo-book at ite-text sa
                    kanya ang petsa at oras.
                  </p>
                  {fees.videoAddon > 0 && !s.payments.some((p) => p.kind === "VIDEO") && (
                    <p className="rounded bg-sky-50 p-2 text-sky-900">
                      💳 Kapag pumayag ang pasyente, hihingan siya ng dagdag na <b>{peso(fees.videoAddon)}</b> sa GCash (video konsulta {peso(fees.video)} lahat).
                      {mustPayFirst ? " Lalabas ang join button sa kanya kapag na-confirm na ang bayad." : ""} Puwede itong gawing libre sa Bayad sa GCash.
                    </p>
                  )}
                  {[1, 2, 3].map((n) => (
                    <div key={n}>
                      <label className="label" htmlFor={`video-slot${n}`}>
                        Oras {n} {n === 1 ? `(${slots.minutes} minuto)` : "(optional)"}
                      </label>
                      <select className="input" id={`video-slot${n}`} name={`slot${n}`} required={n === 1} defaultValue={n === 1 ? (slots.days[0]?.slots[0] ?? "custom") : ""}>
                        {n > 1 && <option value="">Wala</option>}
                        {slots.days.map((d) => (
                          <optgroup key={d.date} label={formatDate(manilaToUtc(d.date, "12:00"))}>
                            {d.slots.map((iso) => (
                              <option key={iso} value={iso}>
                                {formatDate(new Date(iso))}, {formatTime(new Date(iso))}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                        <option value="custom">Ibang oras (ilagay sa ibaba)</option>
                      </select>
                    </div>
                  ))}
                  <p className="muted">
                    Galing sa clinic schedule (Settings → Schedule), tinanggal na ang mga oras na may face-to-face na pasyente, Google Calendar event, o ibang video
                    call.{!slots.days.length && " Walang bakanteng oras sa susunod na 14 na araw."}
                  </p>
                  <details className="rounded-lg border border-slate-200 p-2" open={!slots.days.length}>
                    <summary className="cursor-pointer">Ibang oras (hal. labas sa clinic hours)</summary>
                    <p className="muted my-1">Piliin ang &quot;Ibang oras&quot; sa isa sa itaas. Iche-check pa rin na walang kasabay na booking.</p>
                    <div className="grid grid-cols-2 gap-2">
                      <input className="input" type="date" name="date" defaultValue={todayManila()} min={todayManila()} aria-label="Petsa" />
                      <input className="input" type="time" name="time" defaultValue={manilaTimeString(nextHour)} aria-label="Oras" />
                    </div>
                  </details>
                  <fieldset className="space-y-1">
                    {VIDEO_KINDS.map((k) => (
                      <label key={k} className={`flex items-center gap-2 ${k === "MESSENGER" && !hasMessenger ? "opacity-60" : ""}`}>
                        <input type="radio" name="kind" value={k} required disabled={k === "MESSENGER" && !hasMessenger} defaultChecked={k === startKind} />
                        <span>
                          {VIDEO_LABELS[k]}
                          {k === "MESSENGER" && !hasMessenger && <span className="muted"> (walang Messenger chat ang pasyenteng ito)</span>}
                          {k === "MESSENGER" && hasMessenger && !pageMessengerUrl() && <span className="muted"> (walang Page username sa settings, kaya walang link ng Page sa mensahe)</span>}
                          {k === "MEET" && !meetLink && <span className="muted"> (wala pang link sa settings)</span>}
                          {k === "ZOOM" && !zoomLink && <span className="muted"> (wala pang link sa settings)</span>}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                  <input className="input" name="link" type="url" maxLength={500} placeholder="Kung Ibang link: i-paste dito (https://…)" />
                  <button className="btn-secondary w-full">Ialok ang mga oras sa pasyente</button>
                </form>
              )}
            </section>
          )}

          {s.status === "SENT" && (
            <form action={sendFollowUp.bind(null, s.id)} className="card space-y-2 text-sm">
              <h2 className="font-semibold">Mensahe sa pasyente</h2>
              {followup === "sent" && <p className="rounded bg-emerald-50 p-2 text-emerald-800">✓ Naipadala at naabisuhan ang pasyente.</p>}
              <p className="muted">Para sa sagot sa idinagdag o itinanong ng pasyente. Makikita niya ito sa konsulta page niya, at aabisuhan siya.</p>
              <textarea className="input" name="text" rows={3} required maxLength={4000} placeholder="Hal. Salamat po sa dagdag na info. Ituloy lang po ang…" />
              <button className="btn-secondary">Ipadala sa pasyente</button>
            </form>
          )}

          {s.status !== "CLOSED" && (
            <form action={closeConsult.bind(null, s.id)} className="card space-y-2 text-sm">
              <h2 className="font-semibold">{s.status === "SENT" ? "Isara ang konsulta" : "Isara nang walang sagot"}</h2>
              <p className="muted">
                {s.status === "SENT"
                  ? "Kayo lang ang makakapagsara. Bukas ang usapan hanggang isara ninyo. Pagkasara, hindi na makakapagdagdag ang pasyente, pero makikita pa rin niya ang sagot at reseta ninyo."
                  : "Hal. na-handle na sa telepono o sa ER, o duplicate. Walang ipapadala sa pasyente."}
              </p>
              <input className="input" name="reason" maxLength={200} placeholder="Dahilan (optional)" />
              <button className="btn-secondary">Isara</button>
            </form>
          )}

          <section className="card text-xs text-slate-500">
            Consent: {s.consentVersion} · {formatDateTime(s.consentAt)} · Mobile {s.mobile}{s.email ? ` · ${s.email}` : ""}
          </section>
        </div>
      </div>
    </>
  );
}
