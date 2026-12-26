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
      <PageHeader title="Online konsulta settings" />
      {saved && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Na-save.</p>}
      {error === "consent" && (
        <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Para buksan sa mga pasyente, i-check muna na pumayag si {doctor} (pangalan at estilo niya ang gagamitin ng AI).</p>
      )}
      {error === "link" && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Hindi na-save: ang Meet at Zoom link ay dapat nagsisimula sa https://</p>}
      {error === "fee" && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Hindi na-save: paki-check ang fees (buong piso, at ang video konsulta ay hindi mas mababa sa chat).</p>}
      {error === "gcash" && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Hindi na-save: paki-check ang GCash number (hal. 0917 123 4567).</p>}
      {error === "timing" && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Hindi na-save: 1 hanggang 72 oras para sa sagot, 10 hanggang 120 minuto para sa video call.</p>}
      {error === "qr" && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Hindi na-save ang QR: PNG, JPG o WEBP lang, hanggang 10 MB.</p>}
      {error === "signature" && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Hindi na-save ang pirma. Pumili ulit ng picture at hintaying lumabas ang preview bago mag-Save.</p>}
      {!hasKey && (
        <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Walang AI API key (o naubos ang credits). Bukas pa rin ang online konsulta, pero walang optional na tanong ng AI at walang AI summary para kay Doc. Ilagay ang key sa <Link className="underline" href="/settings/messenger">Messenger settings</Link> (iisa ang key ng Messenger AI at ng online konsulta).
        </p>
      )}

      <section className="card mb-4 space-y-2 text-sm">
        <h2 className="font-semibold">Paano ito gumagana</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Sa <b>{base}/konsulta</b>, kakausapin ng pasyente ang AI assistant ni {doctor}. Malinaw sa kanila na AI ito at hindi si Doc mismo.</li>
          <li>Tatanungin ng AI ang history sa estilo ni Doc. Hindi ito magbibigay ng diagnosis, gamot, o dose (naka-block sa code).</li>
          <li>Emergency: hihinto ang AI, sasabihan ang pasyente na pumunta sa ER o tumawag sa 911, at ie-email si Doc.</li>
          <li>Pagpindot ng &quot;Ipadala kay Doc&quot;, gagawa ang AI ng summary at suggested plan sa <Link className="underline" href="/consults">Para kay Doc</Link>.</li>
          <li>Si Doc ang mag-e-edit at mag-a-approve ng sagot at e-reseta. Saka lang ito makikita ng pasyente (text/email link).</li>
        </ol>
        <p className="muted">Lahat ng chat ay naka-encrypt, naka-link sa lead ng pasyente (kasama sa privacy export at erasure), at naka-audit log.</p>
      </section>

      <form action={saveKonsultaSettings} className="card mb-4 space-y-3 text-sm">
        <label className="flex items-center gap-2 font-medium">
          <input type="checkbox" name="consultEnabled" value="1" defaultChecked={values.consultEnabled === "1"} /> Bukas ang online konsulta sa mga pasyente
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="consultInMessenger" value="1" className="mt-1" defaultChecked={values.consultInMessenger !== "0"} />
          <span>
            <b>Sa Messenger mismo ang online konsulta.</b> Kapag nag-reply ang pasyente ng &quot;online&quot;, sa chat na siya pipili ng chat o video call, ibibigay ang
            pangalan, mobile at kuwento, papayag sa Privacy Notice, at magbabayad sa GCash (screenshot o reference no.) bago magsimula. Lahat ng i-send niya pagkatapos ay
            diretso sa Konsulta ni Doc, at ang sagot ni Doc ay makikita niya sa chat. Kapag naka-off, ang link sa /konsulta ang ipapadala.
          </span>
        </label>
        <label className="flex items-start gap-2 rounded-lg bg-amber-50 p-2">
          <input type="checkbox" name="doctorConsent" className="mt-1" defaultChecked={values.consultEnabled === "1"} />
          <span>Kinukumpirma ko na pumayag si {doctor} na gamitin ang kanyang pangalan at estilo ng AI assistant, at siya ang magre-review ng bawat konsulta.</span>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="consultDoctorName">Pangalan ng doktor</label>
            <input className="input" id="consultDoctorName" name="consultDoctorName" defaultValue={values.consultDoctorName} placeholder={doctor} maxLength={80} />
          </div>
          <div>
            <label className="label" htmlFor="consultDailyLimit">Max AI calls bawat araw</label>
            <input className="input" id="consultDailyLimit" name="consultDailyLimit" type="number" min={0} defaultValue={values.consultDailyLimit} />
            <p className="muted text-xs">Ngayong araw: {values.consultUsage.split(":")[1] ?? 0}</p>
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
            <label className="label" htmlFor="consultFeeNote">Fee note na makikita ng pasyente</label>
            <input className="input" id="consultFeeNote" name="consultFeeNote" defaultValue={values.consultFeeNote} maxLength={300} placeholder="Dagdag na paalala, hal. Senior/PWD: mag-message muna para sa discount." />
          </div>
          <div>
            <label className="label" htmlFor="consultMeetLink">Google Meet link ni Doc (para sa video call)</label>
            <input className="input" id="consultMeetLink" name="consultMeetLink" type="url" defaultValue={values.consultMeetLink} maxLength={500} placeholder="https://meet.google.com/abc-defg-hij" />
          </div>
          <div>
            <label className="label" htmlFor="consultZoomLink">Zoom link ni Doc</label>
            <input className="input" id="consultZoomLink" name="consultZoomLink" type="url" defaultValue={values.consultZoomLink} maxLength={500} placeholder="https://us05web.zoom.us/j/…" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="consultVideoDefault">Karaniwang gamit sa video call</label>
            <select className="input" id="consultVideoDefault" name="consultVideoDefault" defaultValue={values.consultVideoDefault || "MESSENGER"}>
              <option value="MESSENGER">Messenger video call (tatawag si Doc mula sa Facebook Page ng clinic)</option>
              <option value="ZOOM">Zoom</option>
              <option value="MEET">Google Meet</option>
              <option value="JITSI">Jitsi (bagong room kada tawag)</option>
            </select>
            <p className="muted mt-1 text-xs">
              Puwede pa ring pumili ng iba si Doc sa bawat konsulta. Ang Messenger ay para lang sa pasyenteng may Messenger chat sa Page; sa iba, Zoom, Meet o
              Jitsi ang gagamitin. Para gumana: sa Page settings, i-on ang <b>Receive and make calls</b>, at ilagay ang Page username sa{" "}
              <Link className="underline" href="/settings/messenger">Messenger settings</Link>
              {process.env.FB_PAGE_USERNAME ? <> (ngayon: <code>m.me/{process.env.FB_PAGE_USERNAME}</code>)</> : <b> (wala pa)</b>} para maipadala sa pasyente ang link ng Page.
            </p>
          </div>
          <p className="muted text-xs sm:col-span-2">
            Ang Jitsi ay hindi kailangan ng link dito: gagawa ito ng bagong pribadong room kada tawag. Para sa Meet at Zoom, gamitin ang link na may waiting room o
            &quot;Ask to join&quot;, para si Doc ang magpapapasok sa pasyente.
          </p>
        </div>
        <button className="btn">Save</button>
      </form>

      <form id="pirma" action={saveKonsultaSignature} className="card mb-4 space-y-3 text-sm">
        <h2 className="font-semibold">✍️ Pirma ni Doc sa e-reseta</h2>
        <p className="muted">
          Picture ng pirma ni {doctor} sa puting papel (kuha sa phone, malapit at maliwanag). Kusa itong lilinisin: mawawala ang papel at anino, at matitira ang
          tinta. Lalabas ito sa ibabaw ng pangalan ni Doc sa bawat online konsulta e-reseta at sa Reseta form ng clinic (puwedeng i-off doon kung
          pipirmahan sa papel), sa screen, sa print, at sa PDF.
        </p>
        <SignatureUpload current={signature} />
        <button className="btn">Save</button>
      </form>

      <form id="oras" action={saveKonsultaTiming} className="card mb-4 space-y-3 text-sm">
        <h2 className="font-semibold">⏰ Oras ng sagot at video call</h2>
        <p className="rounded-lg bg-emerald-50 p-2 text-emerald-900">
          🌙 Bukas 24 oras ang chat konsulta: puwedeng magsimula, magpadala kay Doc, at magbayad ang pasyente anumang oras. Ang pinipili rito ay kung paano
          bibilangin ang oras ng sagot ni Doc.
        </p>
        <p className="muted">
          Oras ng clinic: <Link className="underline" href="/settings/schedule">Settings → Schedule</Link>
          {hoursText ? ` (${hoursText})` : ""}, tinatanggal ang closed dates. Dahil may face-to-face na pasyente rin si Doc, ang video call ay sa bakanteng
          slot lang ng schedule, at hindi na ito mabo-book ng iba.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="consultReplyHours">Sagot at e-reseta sa loob ng (oras)</label>
            <input className="input" id="consultReplyHours" name="consultReplyHours" type="number" min={1} max={72} step={1} defaultValue={timingValues.consultReplyHours} />
            <p className="muted text-xs">
              Para sa chat-only na pasyente. Mula sa pag-confirm ng bayad (o sa pagtatapos ng video call). Ipapakita sa pasyente ang eksaktong petsa at oras, at
              ite-text siya kapag na-confirm ang bayad. Hal. kung na-confirm ngayon: bago mag-{formatDateTime(sampleDue)}.
            </p>
          </div>
          <div>
            <label className="label" htmlFor="consultReplyClock">Paano bibilangin ang oras ng sagot</label>
            <select className="input" id="consultReplyClock" name="consultReplyClock" defaultValue={timingValues.consultReplyClock === "ALL" ? "ALL" : "CLINIC"}>
              <option value="CLINIC">Oras ng clinic lang (hal. bayad ng 11 PM, bibilang pagbukas ng clinic)</option>
              <option value="ALL">24 oras, araw at gabi</option>
            </select>
            <p className="muted text-xs">Kapag 24 oras, makikita ng pasyente na &quot;sa loob ng {timingValues.consultReplyHours || 7} oras&quot; kahit gabi pa ang bayad.</p>
          </div>
          <div>
            <label className="label" htmlFor="consultVideoMin">Haba ng isang video call (minuto)</label>
            <input className="input" id="consultVideoMin" name="consultVideoMin" type="number" min={10} max={120} step={5} defaultValue={timingValues.consultVideoMin} />
            <p className="muted text-xs">Ito ang laki ng slot na hinaharangan sa Calendar para sa bawat video call.</p>
          </div>
        </div>
        <button className="btn">Save</button>
      </form>

      <form id="bayad" action={saveKonsultaPayment} className="card mb-4 space-y-3 text-sm">
        <h2 className="font-semibold">💳 Bayad sa GCash</h2>
        <p className="muted">
          Makikita ng pasyente ang amount, QR, at GCash number. Ipapadala niya ang reference no. (at screenshot), at iche-check ito ng staff sa{" "}
          <Link className="underline" href="/billing?tab=konsulta">Billing → Konsulta GCash</Link>. Walang kaltas, walang payment gateway. 0 = libre.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="consultFeeChatPhp">Chat konsulta (₱)</label>
            <input className="input" id="consultFeeChatPhp" name="consultFeeChatPhp" type="number" min={0} step={1} defaultValue={payValues.consultFeeChatPhp} />
          </div>
          <div>
            <label className="label" htmlFor="consultFeeVideoPhp">May video call kay Doc (₱, lahat)</label>
            <input className="input" id="consultFeeVideoPhp" name="consultFeeVideoPhp" type="number" min={0} step={1} defaultValue={payValues.consultFeeVideoPhp} />
            <p className="muted text-xs">Kapag nag-schedule si Doc ng video call, sisingilin ang pasyente ng diperensya ({peso(fees.videoAddon)}).</p>
          </div>
          <div>
            <label className="label" htmlFor="consultGcashNumber">GCash number ng clinic</label>
            <input className="input" id="consultGcashNumber" name="consultGcashNumber" type="tel" defaultValue={payValues.consultGcashNumber} maxLength={20} placeholder="0917 123 4567" />
          </div>
          <div>
            <label className="label" htmlFor="consultGcashName">Pangalan sa GCash</label>
            <input className="input" id="consultGcashName" name="consultGcashName" defaultValue={payValues.consultGcashName} maxLength={80} placeholder="Hal. CLINICA MEDICA 101 o I**** L." />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="gcashQr">GCash QR (screenshot mula sa GCash app → QR → Save)</label>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
              {payValues.consultGcashQrKey && (
                <img src="/konsulta/gcash-qr" alt="GCash QR ng clinic" className="h-36 w-36 shrink-0 rounded-lg border border-slate-200 bg-white object-contain" />
              )}
              <div className="space-y-2">
                <input className="input" id="gcashQr" name="gcashQr" type="file" accept="image/png,image/jpeg,image/webp" />
                {payValues.consultGcashQrKey && (
                  <label className="flex items-center gap-2"><input type="checkbox" name="removeQr" /> Tanggalin ang QR</label>
                )}
              </div>
            </div>
          </div>
        </div>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="consultPayFirst" value="1" className="mt-1" defaultChecked={payValues.consultPayFirst === "1"} />
          <span>
            <b>Bayad muna bago basahin ni Doc</b> (recommended). Libre ang chat sa AI; pagkatapos, magbabayad ang pasyente sa GCash. Lalabas lang ang konsulta sa{" "}
            &quot;Para kay Doc&quot; (at may email kay Doc) kapag na-confirm na ang bayad; ang hindi pa bayad ay nasa &quot;Hinihintay ang bayad&quot;. Lalabas lang ang
            video call button kapag bayad na ang video call. Kapag naka-off, puwedeng sumagot si Doc kahit hindi pa bayad. Ang emergency ay hindi kailanman hinihintay
            ang bayad.
          </span>
        </label>
        <button className="btn">Save</button>
      </form>

      <section className="card mb-4 space-y-3 text-sm">
        <h2 className="font-semibold">Ipamigay sa pasyente: CM Konsulta link</h2>
        <p>
          Puwedeng ilagay ng pasyente ang online konsulta sa home screen ng phone o laptop (pangalan: <b>CM Konsulta</b>, may logo ng clinic). Bubukas ito
          diretso sa konsulta, hindi sa staff login. Pagbukas ng link, may <b>Ilagay sa home screen</b> na card na may steps para sa Android, iPhone, at laptop.
        </p>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <img src={qr} alt={`QR code ng ${patientLink}`} width={180} height={180} className="h-44 w-44 shrink-0 rounded-lg border border-slate-200 bg-white" />
          <div className="min-w-0 flex-1 space-y-2">
            <p>
              Link: <code className="break-all">{patientLink}</code>
            </p>
            <a href={qr} download="cm-konsulta-qr.png" className="btn inline-block">I-download ang QR (para sa poster o reception)</a>
            <div>
              <label className="label" htmlFor="shareText">Message na puwedeng i-send sa Messenger o text</label>
              <textarea id="shareText" readOnly className="input h-24 text-sm" defaultValue={shareText} />
            </div>
          </div>
        </div>
        {values.consultEnabled !== "1" ? (
          <p className="rounded-lg bg-amber-50 p-2 text-amber-800">Sarado pa ang online konsulta: makikita ng pasyente ang &quot;Hindi pa bukas&quot; hangga&apos;t hindi ito binubuksan sa itaas.</p>
        ) : null}
      </section>

      <section className="card space-y-2 text-sm">
        <h2 className="font-semibold">Estilo ni {doctor}</h2>
        <p>
          Natutunan na ng AI: <b>{lessons.length}</b> aral.{" "}
          <Link className="text-brand-700 underline" href="/consults/train">Turuan si Doc AI</Link> sa pag-chat: i-paste ang sample replies ni Doc, ang mga tanong na lagi niyang
          tinatanong, at ang general advice niya.
        </p>
        <p className="muted">
          Link para sa pasyente: <code>{base}/konsulta</code>. Sa Messenger, lalabas ang &quot;Online konsulta&quot; button kapag bukas ito.
        </p>
      </section>
    </>
  );
}
