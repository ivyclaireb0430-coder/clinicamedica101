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
  sent: { tone: "bg-emerald-50 text-emerald-800", text: "✓ Prescription sent. The patient was notified." },
  nonotice: { tone: "bg-amber-50 text-amber-900", text: "Prescription sent, but the text or email to the patient did not go through." },
  nofile: { tone: "bg-red-50 text-red-700", text: "Choose a picture or PDF of the prescription." },
  type: { tone: "bg-red-50 text-red-700", text: "Picture (JPG, PNG, HEIC) or PDF only, up to 10 MB." },
  unpaid: { tone: "bg-red-50 text-red-700", text: "Payment not confirmed yet. Confirm the GCash payment first (or make it free)." },
  closed: { tone: "bg-red-50 text-red-700", text: "This consult is already closed." },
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
  invalid: "Please check the date and time of the video call.",
  past: "That time has passed. Choose a time later today or after.",
  link: "The link is not valid. It must start with https://",
  nolink: "No saved link for that yet. Add it in More → Online consults settings, or choose Jitsi.",
  "notify-failed": "Scheduled, but the notice did not go through. Call or text the patient.",
  overlap: "The offered times overlap. Choose separate times.",
  nomessenger: "This patient has no Messenger chat with the Page, so they cannot be called there. Choose Zoom, Meet or Jitsi.",
  taken: "That time is already booked (face-to-face patient, Google Calendar, or another video call). Choose another time.",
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
      <BackLink href="/consults" label="Online consults" />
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
                  <button className="btn-secondary">📁 Create chart</button>
                </form>
              )
            )}
          </div>
        }
      />

      {s.status === "EMERGENCY" && (
        <p className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          ⚠️ Possible emergency ({s.emergencyAt ? formatDateTime(s.emergencyAt) : ""}). The patient was told to go to the ER or call 911, and the AI
          has stopped. Call the patient if needed: <a className="underline" href={`tel:${s.mobile}`}>{s.mobile}</a>.
        </p>
      )}

      {s.videoStatus === "CONFIRMED" && s.videoAt && messengerCall && videoEndAt && videoEndAt > new Date() && ["SUBMITTED", "SENT"].includes(s.status) && (
        // Owner, Dec 8 2026: one button when it's time to call the patient on Messenger.
        <section id="tawag" className="card mb-3 space-y-2 border-sky-300 bg-sky-50 text-sm text-sky-950">
          <p className="font-semibold">
            📹 Messenger video call: <b>{formatDateTime(s.videoAt)}</b>
            {videoEndAt && <> – {formatTime(videoEndAt)}</>}
          </p>
          {messengerName && (
            <p className="flex flex-wrap items-center gap-2">
              👤 Name on Messenger: <b className="select-all">{messengerName}</b> <CopyText text={messengerName} />
            </p>
          )}
          <a className="btn w-full py-3 text-base" href="https://business.facebook.com/latest/inbox/messenger" target="_blank" rel="noopener noreferrer">
            📹 Call on Messenger
          </a>
          <p className="muted">
            This opens the Page's Messenger inbox (on a phone: the Meta Business Suite app). Find the patient's name, open the chat, and tap the video
            call icon. Messenger does not allow calls to start from another app, so it takes one more tap inside Messenger.
          </p>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <section className="card space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">AI summary for Doc</h2>
              <span className="badge bg-violet-100 text-violet-800">AI draft, verify</span>
            </div>
            {!summary ? (
              <p className="muted">No AI summary (not submitted yet, or the AI did not answer). Read the full conversation.</p>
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
                  <List title="Possible assessments (suggestion only)" items={summary.possibleAssessments} />
                  <Field title="Suggested plan (suggestion only)" text={summary.suggestedPlan} />
                </div>
                <List title="Questions to clarify" items={summary.questionsToClarify} />
                {summary.recommendInPerson && <p className="rounded bg-amber-50 p-2 text-amber-900">AI suggestion: needs an in-clinic visit before treatment.</p>}
              </>
            )}
          </section>

          {s.files.some((f) => !f.byDoctor) && (
            <section className="card text-sm">
              <h2 className="mb-2 font-semibold">Files from the patient</h2>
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
                📝 <b>The patient answered or added something</b> ({formatDateTime(s.newInfoAt)}). Read the messages marked &quot;Added&quot; in the conversation below.
              </p>
              {(s.status === "SENT" || s.status === "SUBMITTED") && (
                <form action={markInfoSeen.bind(null, s.id)}>
                  <button className="btn-secondary">Read it, no reply needed</button>
                </form>
              )}
            </section>
          )}

          <section className="card text-sm">
            <h2 className="mb-2 font-semibold">Full conversation</h2>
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
                      {added && <b className="text-amber-700">Added · </b>}
                      {m.sender === "PATIENT" ? "Patient" : m.sender === "SYSTEM" ? "Emergency notice" : m.sender === "DOCTOR" ? doctor : "AI assistant"} · {formatDateTime(m.createdAt)}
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
              <h2 className="font-semibold">💳 GCash payment</h2>
              {s.payments.map((p) => (
                <ConsultPaymentRow key={p.id} p={p} back={`/consults/${s.id}`} canWrite={can(user.role, "billing:write")} canWaive />
              ))}
            </section>
          )}
          {s.status === "SUBMITTED" && (
            <form action={askPatient.bind(null, s.id)} id="tanong" className="card space-y-2 border-2 border-amber-300 text-sm">
              <h2 className="font-semibold">❓ Ask the patient more (history)</h2>
              {ask === "sent" && <p className="rounded bg-emerald-50 p-2 text-emerald-800">✓ Question sent. The patient was notified; their answer will come back here.</p>}
              {ask === "nonotice" && <p className="rounded bg-amber-50 p-2 text-amber-900">The question is on the consult page, but the text or email did not go through. Message the patient.</p>}
              {awaitingAnswer && <p className="rounded bg-sky-50 p-2 text-sky-900">⏳ Still waiting for the patient's answer to your last question. You can still add another question.</p>}
              <p className="muted">
                The patient sees this on their consult page and gets a text or email. You can ask as many times as needed. When you have enough, upload
                the prescription or write your reply below.
              </p>
              <textarea className="input" name="question" rows={4} required maxLength={2000} placeholder={"E.g.\n1. Ilang araw na po ang lagnat, at gaano kataas?\n2. May iniinom po ba kayong gamot ngayon?\n3. May allergy po ba kayo sa gamot?"} />
              <button className="btn">Send question</button>
            </form>
          )}

          {(s.status === "SUBMITTED" || s.status === "SENT") && (
            // Owner, Dec 8 2026: one obvious button for Doc to upload her reseta (photo or PDF) for the patient to download.
            <form id="reseta" action={uploadReseta.bind(null, s.id)} className="card space-y-2 border-brand-300 bg-brand-50/50 text-sm">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold">📷 Upload prescription</h2>
                <Link href={`/rx?consult=${s.id}`} className="btn-secondary text-xs">℞ Make a printable prescription</Link>
              </div>
              {reseta && RESETA_NOTICES[reseta] && <p className={`rounded p-2 ${RESETA_NOTICES[reseta].tone}`}>{RESETA_NOTICES[reseta].text}</p>}
              {s.files.some((f) => f.byDoctor) && (
                <ul className="space-y-1">
                  {s.files.filter((f) => f.byDoctor).map((f) => (
                    <li key={f.id}>
                      ✅ <a className="text-brand-700 underline" href={`/api/consult-files/${f.id}`} target="_blank">{decrypt(f.filenameEnc)}</a>
                      <span className="muted"> · sent {formatDateTime(f.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="muted">
                Take a picture of the prescription or choose a PDF. The patient can download it on their consult page, and we will text them.
                {s.status === "SUBMITTED" ? " It is also sent as your reply." : ""}
              </p>
              <input className="input" type="file" name="file" required accept="image/*,application/pdf" aria-label="Prescription (picture or PDF)" />
              <textarea className="input" name="note" rows={2} maxLength={2000} placeholder="Short message (optional), e.g. Inumin po pagkatapos kumain." />
              <button className="btn w-full py-3 text-base">📤 Upload and send to patient</button>
            </form>
          )}
          {canReply ? (
            <section className="card space-y-3 text-sm">
              <h2 className="font-semibold">Reply from {doctor}</h2>
              {replyLocked && (
                <p className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-amber-900">
                  Payment not confirmed yet. You can read and prepare the reply, but it can only be sent once the GCash payment is confirmed (or made free).
                </p>
              )}
              {!replyLocked && !isSettled(chatPayment) && s.status !== "EMERGENCY" && (
                <p className="rounded-lg bg-amber-50 p-2 text-amber-900">Reminder: the GCash payment for this consult is not confirmed yet.</p>
              )}
              {replyDue && (
                <p className={`rounded-lg p-2 ${replyDue < new Date() ? "bg-red-50 text-red-800" : "bg-sky-50 text-sky-900"}`}>
                  ⏰ The patient was told the reply and e-prescription will arrive by <b>{formatDateTime(replyDue)}</b> ({replyPromiseText(timing.hours, timing.allHours)}
                  {s.videoAt ? " after the video call" : " after payment is confirmed"}).{replyDue < new Date() ? " This is now overdue." : ""}
                </p>
              )}
              <p className="muted">
                Only this is shown to the patient, after you press <b>Approve &amp; send</b>. The AI summary on the left is for you only.
              </p>
              <DoctorReplyForm id={s.id} draft={draft ?? ""} suggestVisit={Boolean(summary?.recommendInPerson)} />
            </section>
          ) : s.status === "SENT" ? (
            <section className="card space-y-2 text-sm">
              <h2 className="font-semibold">Sent ({s.sentAt ? formatDateTime(s.sentAt) : ""})</h2>
              <p className="whitespace-pre-wrap">{sentNote}</p>
              {s.needsVisit && <p className="rounded bg-amber-50 p-2 text-amber-900">🏥 Asked to come to the clinic for a physical exam.</p>}
              {rx.length > 0 && (
                <>
                  <ol className="list-decimal pl-5">{rx.map((r, i) => <li key={i}><b>{r.drug}</b> {r.form} {r.qty && `#${r.qty}`} · Sig: {r.sig}</li>)}</ol>
                  <div className="flex flex-wrap gap-2">
                    <Link className="btn-secondary" href={`/consults/${s.id}/reseta`}>View e-prescription</Link>
                    <Link className="btn-secondary" href={`/consults/${s.id}/reseta?pirma=wala`}>Without signature (clinic copy)</Link>
                  </div>
                </>
              )}
              {draft && sentNote && draft.trim() !== sentNote.trim() && can(user.role, "consult:train") && (
                <Link className="btn-secondary w-full" href={`/consults/train?from=${s.id}`}>🎓 Teach the AI from my edit</Link>
              )}
            </section>
          ) : s.status === "ACTIVE" ? (
            <section className="card text-sm">The patient is still talking to the AI. This moves to &quot;For Doc&quot; when they press &quot;Ipadala kay Doc&quot; (send to Doc).</section>
          ) : null}

          {canVideo && (
            <section className="card space-y-2 text-sm">
              <h2 className="font-semibold">📹 Video call</h2>
              {s.wantsVideo && !s.videoStatus && (
                <p className="rounded-lg bg-sky-50 p-2 text-sky-900">The patient chose a <b>video call</b>. Offer times below.</p>
              )}
              {video?.startsWith("sent-") && <p className="rounded bg-emerald-50 p-2 text-emerald-800">✓ Patient notified ({video.slice(5)}).</p>}
              {video && VIDEO_NOTICES[video] && <p className="rounded bg-red-50 p-2 text-red-700">{VIDEO_NOTICES[video]}</p>}
              {s.videoStatus === "CONFIRMED" && s.videoAt && (videoUrl || messengerCall) ? (
                <>
                  <p className="rounded bg-emerald-50 p-2 text-emerald-900">
                    ✅ The patient accepted: <b>{formatDateTime(s.videoAt)}</b>
                    {videoEndAt && <> – <b>{formatTime(videoEndAt)}</b></>}
                    {messengerCall && <> · on <b>Messenger</b></>}
                  </p>
                  {messengerName && (
                    <p className="rounded bg-sky-50 p-2 text-sky-950">
                      👤 Name on Messenger: <b className="select-all">{messengerName}</b>
                    </p>
                  )}
                  {messengerCall && (
                    <div className="rounded-lg border border-sky-200 bg-sky-50 p-2 text-sky-950">
                      <p className="font-semibold">How to call on Messenger</p>
                      <ol className="list-decimal pl-5">
                        <li>At call time, open the patient's chat as the Page (Meta Business Suite or the Facebook Page app on a phone).</li>
                        <li>Tap the video call icon. If they have not allowed calls yet, send a call request first and wait for them to tap Allow.</li>
                        <li>The patient can also call the Page: they have been told.</li>
                      </ol>
                      <p className="muted mt-1"><b>Receive and make calls</b> must be on in the Page settings.</p>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {messengerCall ? (
                      <>
                        <a className="btn" href="https://business.facebook.com/latest/inbox/messenger" target="_blank" rel="noopener noreferrer">Open the Page inbox</a>
                        {conversation && <Link className="btn-secondary" href={`/inbox/${conversation.id}`}>Chat in the app</Link>}
                      </>
                    ) : (
                      <a className="btn" href={videoUrl ?? "#"} target="_blank" rel="noopener noreferrer">Start / join</a>
                    )}
                    <form action={cancelVideoCall.bind(null, s.id)}>
                      <button className="btn-secondary">Cancel</button>
                    </form>
                  </div>
                  <p className="muted">
                    This time is blocked on the Calendar, so no face-to-face booking can overlap. The patient gets a reminder about 1 hour before the call. To
                    change the time, cancel and offer again.
                  </p>
                </>
              ) : s.videoStatus === "PROPOSED" ? (
                <>
                  <p className="rounded bg-amber-50 p-2 text-amber-900">
                    ⏳ Waiting for the patient to pick one of the times you offered{s.videoKind && VIDEO_LABELS[s.videoKind as keyof typeof VIDEO_LABELS] ? <> ({VIDEO_LABELS[s.videoKind as keyof typeof VIDEO_LABELS]})</> : null}:
                  </p>
                  <ul className="list-disc pl-5">
                    {offered.map((d) => (
                      <li key={d.toISOString()}>
                        {formatDateTime(d)} – {formatTime(new Date(d.getTime() + slots.minutes * 60_000))}
                      </li>
                    ))}
                  </ul>
                  <p className="muted">
                    These times are held on the Calendar while waiting. When the patient picks one, only that one is booked and the rest are released.
                    You will get an email when they answer.
                  </p>
                  <form action={cancelVideoCall.bind(null, s.id)}>
                    <button className="btn-secondary">Withdraw offer</button>
                  </form>
                </>
              ) : (
                <form action={proposeVideoCall.bind(null, s.id)} className="space-y-2">
                  {s.videoStatus === "DECLINED" && (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-amber-950">
                      <p className="font-semibold">The patient cannot make any of the offered times.</p>
                      {patientVideoNote && <p className="whitespace-pre-wrap">They said: &quot;{patientVideoNote}&quot;</p>}
                      <p>Offer other times below.</p>
                    </div>
                  )}
                  <p className="muted">
                    For patients who are far away and cannot come to the clinic. It does not replace a physical exam. Both of you must agree: offer up to 3
                    times, the patient picks one on their consult page (or says when they are free). Only when they pick is it booked, and they get a text
                    with the date and time.
                  </p>
                  {fees.videoAddon > 0 && !s.payments.some((p) => p.kind === "VIDEO") && (
                    <p className="rounded bg-sky-50 p-2 text-sky-900">
                      💳 When the patient accepts, they are asked for an extra <b>{peso(fees.videoAddon)}</b> by GCash (video consult {peso(fees.video)} in total).
                      {mustPayFirst ? " Their join button appears once the payment is confirmed." : ""} You can make it free under GCash payment.
                    </p>
                  )}
                  {[1, 2, 3].map((n) => (
                    <div key={n}>
                      <label className="label" htmlFor={`video-slot${n}`}>
                        Time {n} {n === 1 ? `(${slots.minutes} minutes)` : "(optional)"}
                      </label>
                      <select className="input" id={`video-slot${n}`} name={`slot${n}`} required={n === 1} defaultValue={n === 1 ? (slots.days[0]?.slots[0] ?? "custom") : ""}>
                        {n > 1 && <option value="">None</option>}
                        {slots.days.map((d) => (
                          <optgroup key={d.date} label={formatDate(manilaToUtc(d.date, "12:00"))}>
                            {d.slots.map((iso) => (
                              <option key={iso} value={iso}>
                                {formatDate(new Date(iso))}, {formatTime(new Date(iso))}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                        <option value="custom">Other time (enter below)</option>
                      </select>
                    </div>
                  ))}
                  <p className="muted">
                    From the clinic schedule (Settings → Schedule), minus times with a face-to-face patient, a Google Calendar event, or another video
                    call.{!slots.days.length && " No free times in the next 14 days."}
                  </p>
                  <details className="rounded-lg border border-slate-200 p-2" open={!slots.days.length}>
                    <summary className="cursor-pointer">Other time (e.g. outside clinic hours)</summary>
                    <p className="muted my-1">Choose &quot;Other time&quot; in one of the above. It still checks that nothing else is booked then.</p>
                    <div className="grid grid-cols-2 gap-2">
                      <input className="input" type="date" name="date" defaultValue={todayManila()} min={todayManila()} aria-label="Date" />
                      <input className="input" type="time" name="time" defaultValue={manilaTimeString(nextHour)} aria-label="Time" />
                    </div>
                  </details>
                  <fieldset className="space-y-1">
                    {VIDEO_KINDS.map((k) => (
                      <label key={k} className={`flex items-center gap-2 ${k === "MESSENGER" && !hasMessenger ? "opacity-60" : ""}`}>
                        <input type="radio" name="kind" value={k} required disabled={k === "MESSENGER" && !hasMessenger} defaultChecked={k === startKind} />
                        <span>
                          {VIDEO_LABELS[k]}
                          {k === "MESSENGER" && !hasMessenger && <span className="muted"> (this patient has no Messenger chat)</span>}
                          {k === "MESSENGER" && hasMessenger && !pageMessengerUrl() && <span className="muted"> (no Page username in settings, so the message has no Page link)</span>}
                          {k === "MEET" && !meetLink && <span className="muted"> (no link in settings yet)</span>}
                          {k === "ZOOM" && !zoomLink && <span className="muted"> (no link in settings yet)</span>}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                  <input className="input" name="link" type="url" maxLength={500} placeholder="If Other link: paste it here (https://…)" />
                  <button className="btn-secondary w-full">Offer these times to the patient</button>
                </form>
              )}
            </section>
          )}

          {s.status === "SENT" && (
            <form action={sendFollowUp.bind(null, s.id)} className="card space-y-2 text-sm">
              <h2 className="font-semibold">Message to patient</h2>
              {followup === "sent" && <p className="rounded bg-emerald-50 p-2 text-emerald-800">✓ Sent, and the patient was notified.</p>}
              <p className="muted">For replying to what the patient added or asked. They see it on their consult page and get notified.</p>
              <textarea className="input" name="text" rows={3} required maxLength={4000} placeholder="E.g. Salamat po sa dagdag na info. Ituloy lang po ang…" />
              <button className="btn-secondary">Send to patient</button>
            </form>
          )}

          {s.status !== "CLOSED" && (
            <form action={closeConsult.bind(null, s.id)} className="card space-y-2 text-sm">
              <h2 className="font-semibold">{s.status === "SENT" ? "Close consult" : "Close without reply"}</h2>
              <p className="muted">
                {s.status === "SENT"
                  ? "Only you can close it. The conversation stays open until you close it. After closing, the patient can no longer add anything, but can still see your reply and prescription."
                  : "E.g. already handled by phone or at the ER, or a duplicate. Nothing is sent to the patient."}
              </p>
              <input className="input" name="reason" maxLength={200} placeholder="Reason (optional)" />
              <button className="btn-secondary">Close</button>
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
