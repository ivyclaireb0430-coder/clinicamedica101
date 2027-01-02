import Link from "next/link";
import QRCode from "qrcode";
import { requirePermission } from "@/lib/session";
import { getSetting } from "@/lib/settings";
import { aiApiKey } from "@/lib/messenger/ai-context";
import { consultDoctorName, loadConsultLessons, resetaSignature } from "@/lib/consult/store";
import { BackLink, PageHeader } from "@/components/ui";
import { saveKonsultaPayment, saveKonsultaSettings, saveKonsultaSignature, saveKonsultaTiming } from "./actions";
import { SignatureUpload } from "./SignatureUpload";
import { formatDateTime } from "@/lib/time";
import { clinicHoursText, replyDueFrom, replyTiming } from "@/lib/consult/schedule";
import { consultFees, peso } from "@/lib/consult/payment";

export default async function KonsultaSettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  await requirePermission("settings:manage");
  const { saved, error } = await searchParams;
  const keys = ["consultEnabled", "consultInMessenger", "consultDoctorName", "consultLicenseNo", "consultPtrNo", "consultS2No", "consultFeeNote", "consultMeetLink", "consultZoomLink", "consultVideoDefault", "consultDailyLimit", "consultUsage"] as const;
  const values = Object.fromEntries(await Promise.all(keys.map(async (k) => [k, await getSetting(k)] as const))) as Record<(typeof keys)[number], string>;
  const payKeys = ["consultFeeChatPhp", "consultFeeVideoPhp", "consultGcashName", "consultGcashNumber", "consultGcashQrKey", "consultPayFirst"] as const;
  const payValues = Object.fromEntries(await Promise.all(payKeys.map(async (k) => [k, await getSetting(k)] as const))) as Record<(typeof payKeys)[number], string>;
  const fees = await consultFees();
  const timingValues = {
    consultReplyHours: await getSetting("consultReplyHours"),
    consultVideoMin: await getSetting("consultVideoMin"),
    consultReplyClock: await getSetting("consultReplyClock"),
  };
  const timing = await replyTiming();
  const hoursText = clinicHoursText(timing.rules);
  const sampleDue = replyDueFrom(new Date(), timing);
  const [hasKey, doctor, lessons, signature] = await Promise.all([aiApiKey().then(Boolean), consultDoctorName(), loadConsultLessons(), resetaSignature()]);
  const base = (process.env.APP_URL ?? "").replace(/\/$/, "");
  const patientLink = `${base}/konsulta`;
  const qr = await QRCode.toDataURL(patientLink, { width: 480, margin: 2, color: { dark: "#0f2d4a", light: "#ffffff" } });
  const shareText = `Puwede na po kayong mag-online konsulta kay ${doctor}. Buksan ang link na ito, at puwede rin ninyong i-install sa phone para madaling bumalik: ${patientLink}`;

  return (
    <>
      <BackLink href="/settings" label="More" />
      <PageHeader title="Online consults settings" />
      {saved && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Saved.</p>}
      {error === "consent" && (
        <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">To open it to patients, first check the box confirming {doctor} agreed (the AI uses Doc&apos;s name and style).</p>
      )}
      {error === "link" && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Not saved: Meet and Zoom links must start with https://</p>}
      {error === "fee" && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Not saved: please check the fees (whole pesos, and the video consult cannot be lower than chat).</p>}
      {error === "gcash" && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Not saved: please check the GCash number (e.g. 0917 123 4567).</p>}
      {error === "timing" && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Not saved: 1 to 72 hours for the reply, 10 to 120 minutes for a video call.</p>}
      {error === "qr" && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">QR not saved: PNG, JPG or WEBP only, up to 10 MB.</p>}
      {error === "signature" && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Signature not saved. Choose the picture again and wait for the preview before pressing Save.</p>}
      {!hasKey && (
        <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          No AI API key (or credits ran out). Online consults stay open, but without the AI&apos;s optional questions and without an AI summary for Doc. Add the key in <Link className="underline" href="/settings/messenger">Messenger settings</Link> (Messenger AI and online consults share one key).
        </p>
      )}

      <section className="card mb-4 space-y-2 text-sm">
        <h2 className="font-semibold">How it works</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>At <b>{base}/konsulta</b>, the patient talks to {doctor}&apos;s AI assistant. It is clear to them that this is an AI and not Doc.</li>
          <li>The AI takes the history in Doc&apos;s style. It never gives a diagnosis, medicine or dose (blocked in the code).</li>
          <li>Emergency: the AI stops, the patient is told to go to the ER or call 911, and Doc gets an email.</li>
          <li>When the patient presses &quot;Ipadala kay Doc&quot;, the AI writes a summary and suggested plan in <Link className="underline" href="/consults">For Doc</Link>.</li>
          <li>Doc edits and approves the reply and e-prescription. Only then does the patient see it (text/email link).</li>
        </ol>
        <p className="muted">All chats are encrypted, linked to the patient&apos;s lead (included in privacy export and erasure), and audit-logged.</p>
      </section>

      <form action={saveKonsultaSettings} className="card mb-4 space-y-3 text-sm">
        <label className="flex items-center gap-2 font-medium">
          <input type="checkbox" name="consultEnabled" value="1" defaultChecked={values.consultEnabled === "1"} /> Online consults are open to patients
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="consultInMessenger" value="1" className="mt-1" defaultChecked={values.consultInMessenger !== "0"} />
          <span>
            <b>Run online consults inside Messenger.</b> When a patient replies &quot;online&quot;, they choose chat or video call right in the chat, give their
            name, mobile and story, agree to the Privacy Notice, and pay by GCash (screenshot or reference no.) before starting. Everything they send after that goes
            straight to Doc&apos;s consults, and they see Doc&apos;s reply in the chat. When off, the /konsulta link is sent instead.
          </span>
        </label>
        <label className="flex items-start gap-2 rounded-lg bg-amber-50 p-2">
          <input type="checkbox" name="doctorConsent" className="mt-1" defaultChecked={values.consultEnabled === "1"} />
          <span>I confirm that {doctor} agreed to let the AI assistant use Doc&apos;s name and style, and that Doc reviews every consult.</span>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="consultDoctorName">Doctor&apos;s name</label>
            <input className="input" id="consultDoctorName" name="consultDoctorName" defaultValue={values.consultDoctorName} placeholder={doctor} maxLength={80} />
          </div>
          <div>
            <label className="label" htmlFor="consultDailyLimit">Max AI calls per day</label>
            <input className="input" id="consultDailyLimit" name="consultDailyLimit" type="number" min={0} defaultValue={values.consultDailyLimit} />
            <p className="muted text-xs">Today: {values.consultUsage.split(":")[1] ?? 0}</p>
          </div>
          <div>
            <label className="label" htmlFor="consultLicenseNo">PRC license no.</label>
            <input className="input" id="consultLicenseNo" name="consultLicenseNo" defaultValue={values.consultLicenseNo} maxLength={40} />
          </div>
          <div>
            <label className="label" htmlFor="consultPtrNo">PTR no.</label>
            <input className="input" id="consultPtrNo" name="consultPtrNo" defaultValue={values.consultPtrNo} maxLength={40} />
          </div>
          <div>
            <label className="label" htmlFor="consultS2No">S2 no. (optional)</label>
            <input className="input" id="consultS2No" name="consultS2No" defaultValue={values.consultS2No} maxLength={40} />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="consultFeeNote">Fee note shown to patients</label>
            <input className="input" id="consultFeeNote" name="consultFeeNote" defaultValue={values.consultFeeNote} maxLength={300} placeholder="Extra note (shown to patients), e.g. Senior/PWD: mag-message muna para sa discount." />
          </div>
          <div>
            <label className="label" htmlFor="consultMeetLink">Doc&apos;s Google Meet link (for video calls)</label>
            <input className="input" id="consultMeetLink" name="consultMeetLink" type="url" defaultValue={values.consultMeetLink} maxLength={500} placeholder="https://meet.google.com/abc-defg-hij" />
          </div>
          <div>
            <label className="label" htmlFor="consultZoomLink">Doc&apos;s Zoom link</label>
            <input className="input" id="consultZoomLink" name="consultZoomLink" type="url" defaultValue={values.consultZoomLink} maxLength={500} placeholder="https://us05web.zoom.us/j/…" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="consultVideoDefault">Default for video calls</label>
            <select className="input" id="consultVideoDefault" name="consultVideoDefault" defaultValue={values.consultVideoDefault || "MESSENGER"}>
              <option value="MESSENGER">Messenger video call (Doc calls from the clinic&apos;s Facebook Page)</option>
              <option value="ZOOM">Zoom</option>
              <option value="MEET">Google Meet</option>
              <option value="JITSI">Jitsi (new room for each call)</option>
            </select>
            <p className="muted mt-1 text-xs">
              Doc can still choose another for each consult. Messenger only works for patients who have a Messenger chat with the Page; for others, Zoom, Meet or
              Jitsi is used. To make it work: in the Page settings, turn on <b>Receive and make calls</b>, and add the Page username in{" "}
              <Link className="underline" href="/settings/messenger">Messenger settings</Link>
              {process.env.FB_PAGE_USERNAME ? <> (now: <code>m.me/{process.env.FB_PAGE_USERNAME}</code>)</> : <b> (not set)</b>} so the Page link can be sent to the patient.
            </p>
          </div>
          <p className="muted text-xs sm:col-span-2">
            Jitsi needs no link here: it makes a new private room for each call. For Meet and Zoom, use a link with a waiting room or
            &quot;Ask to join&quot;, so Doc lets the patient in.
          </p>
        </div>
        <button className="btn">Save</button>
      </form>

      <form id="pirma" action={saveKonsultaSignature} className="card mb-4 space-y-3 text-sm">
        <h2 className="font-semibold">✍️ Doc&apos;s signature on e-prescriptions</h2>
        <p className="muted">
          A picture of {doctor}&apos;s signature on white paper (taken with a phone, close up and well lit). It is cleaned up automatically: the paper and shadows
          are removed and only the ink is kept. It appears above Doc&apos;s name on every online consult e-prescription and on the clinic&apos;s Prescription form (you can
          turn it off there when signing on paper), on screen, in print, and in the PDF.
        </p>
        <SignatureUpload current={signature} />
        <button className="btn">Save</button>
      </form>

      <form id="oras" action={saveKonsultaTiming} className="card mb-4 space-y-3 text-sm">
        <h2 className="font-semibold">⏰ Reply time and video calls</h2>
        <p className="rounded-lg bg-emerald-50 p-2 text-emerald-900">
          🌙 Chat consults are open 24 hours: patients can start, send to Doc, and pay at any time. What you choose here is how Doc&apos;s reply time
          is counted.
        </p>
        <p className="muted">
          Clinic hours: <Link className="underline" href="/settings/schedule">Settings → Schedule</Link>
          {hoursText ? ` (${hoursText})` : ""}, minus closed dates. Because Doc also sees face-to-face patients, video calls only go in free
          schedule slots, and that slot can no longer be booked by anyone else.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="consultReplyHours">Reply and e-prescription within (hours)</label>
            <input className="input" id="consultReplyHours" name="consultReplyHours" type="number" min={1} max={72} step={1} defaultValue={timingValues.consultReplyHours} />
            <p className="muted text-xs">
              For chat-only patients. Counted from payment confirmation (or from the end of the video call). The patient sees the exact date and time, and
              gets a text when payment is confirmed. E.g. if confirmed now: by {formatDateTime(sampleDue)}.
            </p>
          </div>
          <div>
            <label className="label" htmlFor="consultReplyClock">How to count the reply time</label>
            <select className="input" id="consultReplyClock" name="consultReplyClock" defaultValue={timingValues.consultReplyClock === "ALL" ? "ALL" : "CLINIC"}>
              <option value="CLINIC">Clinic hours only (e.g. paid at 11 PM, counting starts when the clinic opens)</option>
              <option value="ALL">24 hours, day and night</option>
            </select>
            <p className="muted text-xs">With 24 hours, the patient sees &quot;sa loob ng {timingValues.consultReplyHours || 7} oras&quot; (within N hours) even when they paid at night.</p>
          </div>
          <div>
            <label className="label" htmlFor="consultVideoMin">Length of one video call (minutes)</label>
            <input className="input" id="consultVideoMin" name="consultVideoMin" type="number" min={10} max={120} step={5} defaultValue={timingValues.consultVideoMin} />
            <p className="muted text-xs">This is the slot size blocked on the Calendar for each video call.</p>
          </div>
        </div>
        <button className="btn">Save</button>
      </form>

      <form id="bayad" action={saveKonsultaPayment} className="card mb-4 space-y-3 text-sm">
        <h2 className="font-semibold">💳 GCash payment</h2>
        <p className="muted">
          The patient sees the amount, QR and GCash number. They send the reference no. (and a screenshot), and staff check it in{" "}
          <Link className="underline" href="/billing?tab=konsulta">Billing → Consult GCash</Link>. No fees, no payment gateway. 0 = free.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="consultFeeChatPhp">Chat consult (₱)</label>
            <input className="input" id="consultFeeChatPhp" name="consultFeeChatPhp" type="number" min={0} step={1} defaultValue={payValues.consultFeeChatPhp} />
          </div>
          <div>
            <label className="label" htmlFor="consultFeeVideoPhp">With a video call with Doc (₱, total)</label>
            <input className="input" id="consultFeeVideoPhp" name="consultFeeVideoPhp" type="number" min={0} step={1} defaultValue={payValues.consultFeeVideoPhp} />
            <p className="muted text-xs">When Doc schedules a video call, the patient is charged the difference ({peso(fees.videoAddon)}).</p>
          </div>
          <div>
            <label className="label" htmlFor="consultGcashNumber">Clinic GCash number</label>
            <input className="input" id="consultGcashNumber" name="consultGcashNumber" type="tel" defaultValue={payValues.consultGcashNumber} maxLength={20} placeholder="0917 123 4567" />
          </div>
          <div>
            <label className="label" htmlFor="consultGcashName">Name on GCash</label>
            <input className="input" id="consultGcashName" name="consultGcashName" defaultValue={payValues.consultGcashName} maxLength={80} placeholder="E.g. CLINICA MEDICA 101 or I**** L." />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="gcashQr">GCash QR (screenshot from the GCash app → QR → Save)</label>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
              {payValues.consultGcashQrKey && (
                <img src="/konsulta/gcash-qr" alt="Clinic GCash QR" className="h-36 w-36 shrink-0 rounded-lg border border-slate-200 bg-white object-contain" />
              )}
              <div className="space-y-2">
                <input className="input" id="gcashQr" name="gcashQr" type="file" accept="image/png,image/jpeg,image/webp" />
                {payValues.consultGcashQrKey && (
                  <label className="flex items-center gap-2"><input type="checkbox" name="removeQr" /> Remove QR</label>
                )}
              </div>
            </div>
          </div>
        </div>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="consultPayFirst" value="1" className="mt-1" defaultChecked={payValues.consultPayFirst === "1"} />
          <span>
            <b>Pay before Doc reads it</b> (recommended). The AI chat is free; afterwards the patient pays by GCash. The consult only shows in{" "}
            &quot;For Doc&quot; (and Doc gets an email) once payment is confirmed; unpaid ones are in &quot;Awaiting payment&quot;. The video call
            button only shows once the video call is paid. When off, Doc can reply even before payment. Emergencies never wait
            for payment.
          </span>
        </label>
        <button className="btn">Save</button>
      </form>

      <section className="card mb-4 space-y-3 text-sm">
        <h2 className="font-semibold">Share with patients: CM Konsulta app</h2>
        <p>
          Patients can install online consults on their phone or laptop like an app (name: <b>CM Konsulta</b>, with the clinic logo). It opens
          straight to the consult, not the staff login. When they open the link, an <b>I-install ang app</b> (install the app) card shows steps for Android, iPhone and laptop.
        </p>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <img src={qr} alt={`QR code for ${patientLink}`} width={180} height={180} className="h-44 w-44 shrink-0 rounded-lg border border-slate-200 bg-white" />
          <div className="min-w-0 flex-1 space-y-2">
            <p>
              Link: <code className="break-all">{patientLink}</code>
            </p>
            <a href={qr} download="cm-konsulta-qr.png" className="btn inline-block">Download QR (for a poster or reception)</a>
            <div>
              <label className="label" htmlFor="shareText">Message you can send by Messenger or text</label>
              <textarea id="shareText" readOnly className="input h-24 text-sm" defaultValue={shareText} />
            </div>
          </div>
        </div>
        {values.consultEnabled !== "1" ? (
          <p className="rounded-lg bg-amber-50 p-2 text-amber-800">Online consults are closed: patients see &quot;Hindi pa bukas&quot; (not open yet) until you open it above.</p>
        ) : null}
      </section>

      <section className="card space-y-2 text-sm">
        <h2 className="font-semibold">{doctor}&apos;s style</h2>
        <p>
          The AI has learned: <b>{lessons.length}</b> lessons.{" "}
          <Link className="text-brand-700 underline" href="/consults/train">Train Doc AI</Link> by chatting: paste Doc&apos;s sample replies, the questions Doc always
          asks, and Doc&apos;s general advice.
        </p>
        <p className="muted">
          Patient link: <code>{base}/konsulta</code>. In Messenger, the &quot;Online konsulta&quot; button shows when it is open.
        </p>
      </section>
    </>
  );
}
