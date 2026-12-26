import { requirePermission } from "@/lib/session";
import { getSetting } from "@/lib/settings";
import { formatDateTime } from "@/lib/time";
import { messengerConfigured, REMINDER_TEMPLATE_BODY } from "@/lib/messenger/meta";
import { googleConfigured } from "@/lib/google";
import { loadSmtp } from "@/lib/email";
import { BackLink, PageHeader } from "@/components/ui";
import { saveCommentSettings, saveFacebookKeys, saveAiApiKey, saveAiSettings, resubscribeWebhooks, saveMessengerSettings, setBotcakeLink, saveAiFallbackText, saveOnlineReplyText, saveConvertTexts, setupReminderTemplate } from "../actions";
import { aiConfigured, MESSENGER_AI_MODELS, messengerModel } from "@/lib/messenger/ai";
import { aiApiKey, aiUsageToday } from "@/lib/messenger/ai-context";
import { AiTester } from "./AiTester";
import { botcakeKey, fallbackTemplate } from "@/lib/messenger/botcake-reply";
import { META_FIELDS, SECRET_FIELDS, fieldsFromServer, loadStoredMetaCreds, type MetaField } from "@/lib/messenger/meta-creds";

const FB_ERRORS: Record<string, string> = {
  appid: "App ID (numero lang)",
  pageid: "Page ID (numero lang)",
  secret: "App Secret (32 na letra at numero)",
  token: "Page access token (nagsisimula sa EAA)",
  username: "Page username (walang @ o space)",
};

export default async function MessengerSettings({ searchParams }: { searchParams: Promise<{ comment_error?: string; saved?: string; template?: string; template_error?: string; key_error?: string; fb_error?: string; webhook?: string; webhook_error?: string; botcake?: string }> }) {
  await requirePermission("settings:manage");
  const sp = await searchParams;
  const [automation, reminders, sms, noShowHours, template] = await Promise.all([
    getSetting("automationEnabled"), getSetting("remindersEnabled"), getSetting("smsEnabled"), getSetting("autoNoShowHours"), getSetting("utilityTemplateName"),
  ]);
  const [aiOn, aiHealth, aiLimit, aiUsed, aiModel, aiKeywordFirst] = await Promise.all([
    getSetting("aiRepliesEnabled"), getSetting("aiHealthInquiries"), getSetting("aiDailyLimit"), aiUsageToday(), getSetting("aiModel"), getSetting("aiKeywordFirst"),
  ]);
  const aiLastError = parseAiError(await getSetting("aiLastError"));
  const [commentOn, commentPrivate, commentPublic] = await Promise.all([getSetting("commentRepliesEnabled"), getSetting("commentPrivateText"), getSetting("commentPublicText")]);
  const fbFromServer = fieldsFromServer();
  const fbStored = await loadStoredMetaCreds().catch(() => ({}) as Partial<Record<MetaField, string>>);
  const verifyToken = process.env.META_VERIFY_TOKEN ?? "";
  const aiFromServer = aiConfigured();
  const aiReady = Boolean(await aiApiKey());
  const smsReady = Boolean(process.env.SEMAPHORE_API_KEY);
  const smtpReady = Boolean(await loadSmtp());
  const appUrl = process.env.APP_URL ?? "https://your-domain";
  const bcKey = await botcakeKey();
  const bcLast = parseLastCall(await getSetting("botcakeLastCall"));
  const aiFallback = await getSetting("aiFallbackText");
  const onlineReply = await getSetting("onlineReplyText");
  const [valueReplyText, valueReplyShortText, leadNudgesEnabled, leadNudge1Text, leadNudge2Text, guideEnabled, guideDocGreeting, guideDocGreetingText, guideTeamGreetingText] = await Promise.all(
    (["valueReplyText", "valueReplyShortText", "leadNudgesEnabled", "leadNudge1Text", "leadNudge2Text", "guideEnabled", "guideDocGreeting", "guideDocGreetingText", "guideTeamGreetingText"] as const).map((k) => getSetting(k)),
  );
  const bcUrl = bcKey ? `${appUrl.replace(/\/$/, "")}/api/webhooks/botcake?key=${bcKey}` : "";

  return (
    <>
      <BackLink href="/settings" label="Settings" />
      <PageHeader title="Messenger & reminders" />
      {sp.saved && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Saved.</p>}
      {sp.template && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Reminder template created on Meta.</p>}
      {sp.webhook && <p className="mb-3 rounded-lg bg-green-50 p-3 text-sm text-green-800">Naka-subscribe na ulit ang Page sa Messenger webhook. ✅</p>}
      {sp.webhook_error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Hindi na-subscribe ang webhook: {sp.webhook_error}</p>}
      {sp.fb_error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Mukhang mali ang {FB_ERRORS[sp.fb_error] ?? "Facebook key"}. Baka na-autofill ng browser ang email o password; burahin at ilagay ang tamang value.</p>}
      {sp.comment_error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Kulang o masyadong mahaba ang message para sa mga nag-comment.</p>}
      {sp.key_error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Mukhang hindi buo ang API key. Dapat nagsisimula ito sa sk-ant- at walang ibang kasama.</p>}
      {sp.template_error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Meta error: {sp.template_error}</p>}

      <div className="grid gap-4 md:grid-cols-2">
        <form action={saveMessengerSettings} className="card space-y-3 text-sm">
          <h2>Automation</h2>
          <label className="flex items-center gap-2"><input type="checkbox" name="automationEnabled" defaultChecked={automation === "1"} /> Messenger auto-replies</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="remindersEnabled" defaultChecked={reminders === "1"} /> Automatic appointment reminders</label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="smsEnabled" defaultChecked={sms === "1"} /> SMS fallback (Semaphore, paid per text)
          </label>
          {!smsReady && <p className="muted">SMS won&apos;t send until SEMAPHORE_API_KEY is added to the server settings.</p>}
          <div>
            <label className="label" htmlFor="autoNoShowHours">Auto-mark No-show after (hours past end time)</label>
            <input id="autoNoShowHours" name="autoNoShowHours" type="number" min={1} max={48} className="input" defaultValue={noShowHours} />
          </div>
          <button className="btn">Save</button>
        </form>

        <section className="card space-y-2 text-sm">
          <h2>Connection status</h2>
          <div>Facebook Page: <b>{messengerConfigured() ? "Connected" : "Not set up yet"}</b></div>
          <div>Email (reminders, doctor alerts): <b>{smtpReady ? "Clinic mailbox" : googleConfigured() ? "Uses the Google connection" : "Not set up yet"}</b> · <a className="underline" href="/settings/email">Settings → Email</a></div>
          <div>SMS: <b>{smsReady ? "API key set" : "No API key yet"}</b></div>
          <div className="muted break-all">Webhook URL for the Meta app: {appUrl}/api/webhooks/messenger</div>
          <div className="muted">Reminders cron: {appUrl}/api/cron/reminders (every 15 minutes)</div>
        </section>

        <section className="card space-y-3 text-sm md:col-span-2">
          <h2>Facebook Page connection</h2>
          <p>Kopyahin ang dalawang ito papunta sa Meta app → Messenger API Settings → Configure webhooks:</p>
          <div className="space-y-1 rounded bg-slate-50 p-2">
            <div className="break-all">Callback URL: <b className="select-all">{appUrl}/api/webhooks/messenger</b></div>
            <div className="break-all">Verify token: <b className="select-all">{verifyToken || "wala (META_VERIFY_TOKEN)"}</b></div>
          </div>
          <WebhookStatus />
          <form action={saveFacebookKeys} className="grid gap-2 md:grid-cols-2">
            {(Object.keys(META_FIELDS) as MetaField[]).map((k) => {
              const onServer = fbFromServer.has(k);
              const saved = Boolean(fbStored[k]);
              const secret = SECRET_FIELDS.includes(k);
              return (
                <div key={k}>
                  <label className="label" htmlFor={k}>
                    {META_FIELDS[k]} {onServer ? "· set sa server" : saved ? "· naka-save ✓" : ""}
                  </label>
                  <input
                    id={k}
                    name={k}
                    // No type="password" here: browsers fill a saved login (email + password) into the
                    // nearest text/password pair and ignore autocomplete. Mask secrets with CSS instead.
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    style={secret ? ({ WebkitTextSecurity: "disc" } as React.CSSProperties) : undefined}
                    data-1p-ignore
                    data-lpignore="true"
                    className="input"
                    disabled={onServer}
                    placeholder={saved ? (secret ? "naka-save (iwanang blangko para hindi palitan)" : fbStored[k]) : ""}
                  />
                </div>
              );
            })}
            <div className="flex items-end gap-2">
              <button className="btn">I-save ang Facebook keys</button>
              {Object.keys(fbStored).length > 0 && <button className="btn-secondary" name="clear" value="1">Alisin lahat</button>}
            </div>
          </form>
          <p className="muted text-xs">Naka-encrypt ang mga key at hindi na ipinapakita ulit. Iwanang blangko ang field para hindi palitan.</p>
        </section>

        <section className="card space-y-3 text-sm md:col-span-2">
          <h2>AI replies (Messenger inquiries)</h2>
          <p>
            Kapag hindi tugma sa mga button o keyword ang message (hal. galing sa ad: &quot;interested po&quot;, &quot;may HMO ba?&quot;), ang AI ang
            sasagot gamit lang ang clinic info: fees, promo, oras, location, services, at hihikayatin silang mag-book. Hindi ito
            nagbibigay ng medical advice. Ang mukhang emergency ay agad na ipinapasa sa doktor at staff.
          </p>
          <div>AI provider key: <b>{aiFromServer ? "Set (sa server)" : aiReady ? "Set" : "Not set yet"}</b> · Nagamit ngayong araw: <b>{aiUsed}</b> / {aiLimit}</div>
          {aiLastError && (
            <div className="rounded bg-amber-50 p-2 text-amber-900">
              Huling error ng AI: <b>{formatDateTime(new Date(aiLastError.at))}</b>: {aiErrorLabel(aiLastError.reason)}
            </div>
          )}
          {!aiFromServer && (
            <form action={saveAiApiKey} className="flex flex-wrap items-end gap-2">
              <div className="min-w-64 flex-1">
                <label className="label" htmlFor="apiKey">{aiReady ? "Palitan ang Anthropic API key" : "I-paste ang Anthropic API key (nagsisimula sa sk-ant-)"}</label>
                <input id="apiKey" name="apiKey" type="text" autoComplete="off" spellCheck={false} style={{ WebkitTextSecurity: "disc" } as React.CSSProperties} data-1p-ignore data-lpignore="true" className="input" placeholder="sk-ant-..." required />
              </div>
              <button className="btn">I-save ang key</button>
              {aiReady && (
                <button className="btn-secondary" name="clear" value="1" formNoValidate>Alisin</button>
              )}
            </form>
          )}
          {!aiFromServer && <p className="muted text-xs">Naka-encrypt ang key sa database at hindi na ito ipinapakita ulit.</p>}
          <form action={saveAiSettings} className="flex flex-wrap items-end gap-3">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="aiRepliesEnabled" defaultChecked={aiOn === "1"} disabled={!aiReady} /> I-on ang AI replies
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="aiHealthInquiries" defaultChecked={aiHealth === "1"} /> Sagutin din ang mga tanong tungkol sa sakit
              (walang medical advice, iimbitahang mag-book; aabisuhan pa rin ang doktor)
            </label>
            <div>
              <label className="label" htmlFor="aiDailyLimit">Max AI replies bawat araw</label>
              <input id="aiDailyLimit" name="aiDailyLimit" type="number" min={0} max={5000} className="input w-28" defaultValue={aiLimit} />
            </div>
            <div>
              <label className="label" htmlFor="aiModel">AI model</label>
              <select id="aiModel" name="aiModel" className="input" defaultValue={messengerModel(aiModel)}>
                {MESSENGER_AI_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="aiKeywordFirst" defaultChecked={aiKeywordFirst !== "0"} /> Libreng sagot (walang AI) kapag MAKATI o ONLINE
              lang ang reply ng lead: diretso nang ipapadala ang link
            </label>
            <button className="btn">Save</button>
          </form>
          <p>
            <a className="underline" href="/settings/messenger/examples">Halimbawang reply para sa AI →</a> Pumili ng mga dating reply ng
            staff para gayahin ng AI ang tono ninyo.
          </p>
          <p className="muted">Kapag naka-on, idinadagdag sa Privacy Notice na ang mga general na message ay pinoproseso ng AI provider.</p>
          <p>
            <a className="btn inline-block" href="/settings/messenger/train">Turuan ang AI →</a>{" "}
            <span className="muted">Kausapin ang AI para turuan ito ng impormasyon at ng paraan ng pagsagot, gaya ng sa Meta AI.</span>
          </p>
          <p>
            <a className="btn-secondary inline-block" href="/settings/messenger/practice">Practice chat →</a>{" "}
            <span className="muted">Kausapin ang buong bot (AI, buttons at booking) na parang pasyente. Walang ipinapadala.</span>
          </p>
          {aiReady && (
            <div className="border-t border-slate-100 pt-3">
              <h3 className="mb-2 font-semibold">Subukan muna at ikumpara ang mga model</h3>
              <AiTester savedModel={messengerModel(aiModel)} />
            </div>
          )}
        </section>

        <section className="card space-y-3 text-sm md:col-span-2">
          <h2>Auto-message sa mga nag-comment (posts at ads)</h2>
          <p>
            Kapag may nag-comment sa post o ad ng Page, padadalhan sila ng isang private message sa Messenger. Kapag sumagot sila, ang bot at
            AI na ang bahala, at lalabas ang usapan sa Inbox. Isang message lang bawat tao bawat post sa loob ng 7 araw.
          </p>
          <p className="muted">
            Kailangan: sa Meta app, i-subscribe ang Page sa <b>feed</b> (bukod sa messages), at ang permission na pages_read_engagement
            (at pages_manage_engagement para sa public reply). Huwag itong i-on habang naka-on pa ang Botcake, para hindi doble ang message.
          </p>
          <form action={saveCommentSettings} className="space-y-2">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="commentRepliesEnabled" defaultChecked={commentOn === "1"} /> I-on ang auto-message sa mga nag-comment
            </label>
            <div>
              <label className="label" htmlFor="commentPrivateText">Private message sa Messenger ({"{name}"} = pangalan ng nag-comment)</label>
              <textarea id="commentPrivateText" name="commentPrivateText" rows={3} maxLength={1000} className="input" defaultValue={commentPrivate} required />
            </div>
            <div>
              <label className="label" htmlFor="commentPublicText">Public reply sa comment (iwanang blangko kung ayaw)</label>
              <input id="commentPublicText" name="commentPublicText" maxLength={500} className="input" defaultValue={commentPublic} />
            </div>
            <button className="btn">Save</button>
          </form>
        </section>

        <section id="botcake" className="card space-y-2 text-sm md:col-span-2">
          <h2>Botcake → AI na sagot</h2>
          <p>
            Habang hinihintay ang Meta, puwedeng tawagin ng Botcake ang link na ito para sa sagot ng AI sa mga tanong na hindi alam ng
            Botcake. Nasa Inbox dito ang mga usapan. Walang AI label sa sagot. Kailangang naka-on ang AI replies sa itaas.
          </p>
          {sp.botcake && <p className="rounded bg-green-50 p-2 text-green-800">Na-save. ✅</p>}
          {bcUrl ? (
            <>
              <p>Link para sa Botcake (lihim ito: sa Botcake lang ilagay, huwag i-send sa chat):</p>
              <input readOnly className="input w-full font-mono text-xs" value={bcUrl} />
              <p className="muted">
                Sa Botcake: &quot;Add a request for dynamic content&quot;, GET, ang link na ito, at Params <code>psid</code> = PSID at <code>text</code> = Last text input
                (piliin gamit ang {"{ }"}). Ipapakita ng Botcake ang sagot bilang message.
              </p>
              <p>
                Huling tawag ng Botcake:{" "}
                {bcLast ? <b>{formatDateTime(new Date(bcLast.at))} ({bcLast.method}): {lastCallLabel(bcLast.result)}</b> : <b>wala pa</b>}
              </p>
              <form action={saveAiFallbackText} className="space-y-1">
                <label className="label" htmlFor="aiFallbackText">Sagot kapag hindi makasagot ang AI (naabot ang limit, ubos ang credits, o may error)</label>
                <textarea id="aiFallbackText" name="aiFallbackText" rows={4} maxLength={900} className="input w-full" defaultValue={fallbackTemplate(aiFallback)} />
                <p className="muted">
                  Puwedeng gamitin ang <code>{"{first_name}"}</code> (pangalan ng pasyente) at <code>{"{link}"}</code> (link para pumili ng petsa). Huwag
                  maglagay ng presyo na puwedeng magbago nang hindi naa-update dito.
                </p>
                <button className="btn-secondary">I-save ang sagot</button>
              </form>
              <form action={saveOnlineReplyText} className="space-y-1">
                <label className="label" htmlFor="onlineReplyText">Sagot kapag nagtanong tungkol sa online konsulta (online, video call, hindi makapunta)</label>
                <textarea id="onlineReplyText" name="onlineReplyText" rows={6} maxLength={900} className="input w-full" defaultValue={onlineReply} />
                <p className="muted">
                  Puwedeng gamitin ang <code>{"{first_name}"}</code>, <code>{"{chat_fee}"}</code> at <code>{"{video_fee}"}</code> (mula sa Settings › Online
                  konsulta), at <code>{"{link}"}</code> (maikling link papunta sa konsulta form). Ginagamit lang ito kapag bukas ang online konsulta.
                </p>
                <button className="btn-secondary">I-save ang sagot</button>
              </form>
              <div className="flex gap-2">
                <form action={setBotcakeLink}><input type="hidden" name="on" value="1" /><button className="btn-secondary">Gumawa ng bagong link</button></form>
                <form action={setBotcakeLink}><input type="hidden" name="on" value="0" /><button className="btn-secondary">I-off</button></form>
              </div>
            </>
          ) : (
            <form action={setBotcakeLink}><input type="hidden" name="on" value="1" /><button className="btn" disabled={aiOn !== "1" || !aiReady}>Gumawa ng link para sa Botcake</button></form>
          )}
        </section>

        <section id="convert" className="card space-y-2 text-sm md:col-span-2">
          <h2 className="font-semibold">Pag-convert ng leads sa consultation</h2>
          <p className="muted">
            Hindi nagbibigay ng presyo ng treatment ang bot: si Doc ang magsasabi pagkatapos ng assessment. Ang malinaw na alok ay ang consultation.
            Puwedeng gamitin ang <code>{"{first_name}"}</code>, <code>{"{consult_fee}"}</code>, <code>{"{times}"}</code> (pinakamalapit na bakanteng oras),{" "}
            <code>{"{link}"}</code> (face to face booking) at <code>{"{konsulta_link}"}</code> (online konsulta). Ang linya na walang laman ay hindi isasama.
          </p>
          <form action={saveConvertTexts} className="space-y-1">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="guideEnabled" value="1" defaultChecked={guideEnabled !== "0"} /> Guided chat: bati, tanong tungkol sa concern, 1 o 2
              tamang impormasyon, tapos Makati o online, at saka isang link lang
            </label>
            <label className="label" htmlFor="guideTeamGreetingText">Unang bati mula sa team ni Doc</label>
            <textarea id="guideTeamGreetingText" name="guideTeamGreetingText" rows={4} maxLength={900} className="input w-full" defaultValue={guideTeamGreetingText} />
            <label className="label" htmlFor="guideDocGreetingText">Unang bati mula mismo kay Doc (gamitin lang kapag aprubado ni Doc ang wording)</label>
            <textarea id="guideDocGreetingText" name="guideDocGreetingText" rows={4} maxLength={900} className="input w-full" defaultValue={guideDocGreetingText} />
            <label className="flex items-center gap-2">
              <input type="checkbox" name="guideDocGreeting" value="1" defaultChecked={guideDocGreeting === "1"} /> Aprubado ni Doc: lahat ng sagot ng guided chat ay sa boses niya
            </label>
            <label className="label" htmlFor="valueReplyText">Sagot kapag nagtanong ng presyo ng treatment, ilang session, o kung kailangang ma-confine</label>
            <textarea id="valueReplyText" name="valueReplyText" rows={8} maxLength={900} className="input w-full" defaultValue={valueReplyText} />
            <label className="label" htmlFor="valueReplyShortText">Mas maikling sagot kapag naibigay na ang nasa itaas sa parehong chat</label>
            <textarea id="valueReplyShortText" name="valueReplyShortText" rows={4} maxLength={900} className="input w-full" defaultValue={valueReplyShortText} />
            <label className="label" htmlFor="leadNudge1Text">1st follow-up sa Messenger (mga 20 oras pagkatapos ng huling message, kung hindi pa nag-book)</label>
            <textarea id="leadNudge1Text" name="leadNudge1Text" rows={4} maxLength={900} className="input w-full" defaultValue={leadNudge1Text} />
            <label className="label" htmlFor="leadNudge2Text">2nd follow-up sa day 3 (SMS o email lang, kung may number o email)</label>
            <textarea id="leadNudge2Text" name="leadNudge2Text" rows={4} maxLength={900} className="input w-full" defaultValue={leadNudge2Text} />
            <label className="flex items-center gap-2">
              <input type="checkbox" name="leadNudgesEnabled" value="1" defaultChecked={leadNudgesEnabled === "1"} /> I-on ang automatic follow-up sa hindi pa nag-book
            </label>
            <p className="muted">
              Sa Messenger, puwede lang mag-message ang Page sa loob ng 24 oras mula sa huling message ng pasyente, kaya SMS o email ang day 3. Ang mga chat na
              galing sa Botcake ay hindi pa maaabot ng app hanggang ma-approve ng Meta: i-set up muna ang follow-up sa Botcake (tingnan ang SOP).
            </p>
            <button className="btn-secondary">I-save</button>
          </form>
        </section>

        <section className="card space-y-2 text-sm md:col-span-2">
          <h2>Webhook ng Page</h2>
          <p>
            I-click kung hindi dumarating sa Inbox ang mga message, o pagkatapos palitan ang Page. Ise-subscribe ulit ang Page sa
            messages, postbacks, referrals at echoes.
          </p>
          <form action={resubscribeWebhooks}>
            <button className="btn-secondary" disabled={!messengerConfigured()}>I-subscribe ulit ang webhook</button>
          </form>
        </section>

        <section className="card space-y-2 text-sm md:col-span-2">
          <h2>Reminders outside the 24-hour window</h2>
          <p>
            Meta only allows free replies within 24 hours of the patient&apos;s last message. For reminders after that, Meta requires an
            approved <b>utility template</b>. Order the system tries: Messenger (within 24h) → Messenger template → email → SMS.
          </p>
          <p className="rounded bg-slate-50 p-2 text-xs">{REMINDER_TEMPLATE_BODY}</p>
          <p>Template: <b>{template || "not created yet"}</b></p>
          <form action={setupReminderTemplate}>
            <button className="btn-secondary" disabled={!messengerConfigured()}>Create template on Meta</button>
          </form>
          <p className="muted">Needs the page_utility_messaging permission on the Meta app.</p>
        </section>
      </div>
    </>
  );
}

const FALLBACK_LABELS: Record<string, string> = {
  ai_off: "⚠️ hindi sumagot ang AI: naka-off ang AI replies o walang API key",
  cap: "⚠️ hindi sumagot ang AI: naabot na ang limit ngayong araw",
  ai_error: "❌ hindi sumagot ang AI: nagka-error (tingnan ang \"Huling error ng AI\" sa itaas)",
};

function lastCallLabel(result: string): string {
  if (result.startsWith("fallback:")) return FALLBACK_LABELS[result.slice(9)] ?? result;
  if (result.startsWith("missing:")) return `${LAST_CALL_LABELS.missing} (${result.slice(8)})`;
  return LAST_CALL_LABELS[result] ?? result;
}

const LAST_CALL_LABELS: Record<string, string> = {
  ok: "✅ sumagot ang AI",
  wrong_key: "❌ maling key (luma ang link sa Botcake)",
  missing: "❌ walang laman na variable",
  rate_limited: "⚠️ sobrang dami ng tawag mula sa iisang tao",
  error: "❌ nagka-error sa system",
};

function parseAiError(raw: string): { at: string; reason: string } | null {
  try {
    const v = JSON.parse(raw);
    return v && typeof v.at === "string" && typeof v.reason === "string" ? v : null;
  } catch {
    return null;
  }
}

function aiErrorLabel(reason: string): string {
  if (reason === "cap") return "naabot ang limit ngayong araw (taasan ang Max AI replies sa ibaba)";
  if (/credit balance|billing|insufficient/i.test(reason)) return "ubos na ang credits sa Anthropic account (mag-top up sa console.anthropic.com → Billing)";
  if (/^api:401|authentication|invalid x-api-key/i.test(reason)) return "mali o expired ang AI API key (palitan sa ibaba)";
  if (/^api:429|rate.?limit/i.test(reason)) return "sobrang daming request nang sabay (rate limit); kusang babalik";
  if (/^api:5\d\d|overloaded/i.test(reason)) return "may problema sa AI provider; kusang babalik";
  return reason;
}

function parseLastCall(raw: string): { at: string; result: string; method: string } | null {
  try {
    const v = JSON.parse(raw);
    return v && typeof v.at === "string" && typeof v.result === "string" ? { at: v.at, result: v.result, method: String(v.method ?? "") } : null;
  } catch {
    return null;
  }
}

async function WebhookStatus() {
  const [okAt, badAt] = await Promise.all([getSetting("messengerLastOkAt"), getSetting("messengerLastBadSigAt")]);
  const ok = okAt ? new Date(okAt) : null;
  const bad = badAt ? new Date(badAt) : null;
  if (bad && (!ok || bad > ok)) {
    return (
      <p className="rounded-lg bg-red-50 p-2 text-red-700">
        May message galing Facebook noong {formatDateTime(bad)} pero tinanggihan dahil mali ang App Secret. I-paste ulit ang tamang
        App Secret mula sa Meta (App settings → Basic → Show) at i-save.
      </p>
    );
  }
  if (ok) return <p className="rounded-lg bg-emerald-50 p-2 text-emerald-800">Huling message galing Facebook: {formatDateTime(ok)} ✓</p>;
  return <p className="muted">Wala pang natatanggap na message galing Facebook. Mag-message sa Page para i-test.</p>;
}
