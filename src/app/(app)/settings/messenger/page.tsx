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
  appid: "App ID (numbers only)",
  pageid: "Page ID (numbers only)",
  secret: "App Secret (32 letters and numbers)",
  token: "Page access token (starts with EAA)",
  username: "Page username (no @ or spaces)",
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
      {sp.webhook && <p className="mb-3 rounded-lg bg-green-50 p-3 text-sm text-green-800">The Page is subscribed to the Messenger webhook again. ✅</p>}
      {sp.webhook_error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Webhook not subscribed: {sp.webhook_error}</p>}
      {sp.fb_error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">The {FB_ERRORS[sp.fb_error] ?? "Facebook key"} looks wrong. The browser may have autofilled an email or password; clear it and enter the right value.</p>}
      {sp.comment_error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">The message for commenters is missing or too long.</p>}
      {sp.key_error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">The API key looks incomplete. It must start with sk-ant- and contain nothing else.</p>}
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
          <p>Copy these two into the Meta app → Messenger API Settings → Configure webhooks:</p>
          <div className="space-y-1 rounded bg-slate-50 p-2">
            <div className="break-all">Callback URL: <b className="select-all">{appUrl}/api/webhooks/messenger</b></div>
            <div className="break-all">Verify token: <b className="select-all">{verifyToken || "none (META_VERIFY_TOKEN)"}</b></div>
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
                    {META_FIELDS[k]} {onServer ? "· set on server" : saved ? "· saved ✓" : ""}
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
                    placeholder={saved ? (secret ? "saved (leave blank to keep)" : fbStored[k]) : ""}
                  />
                </div>
              );
            })}
            <div className="flex items-end gap-2">
              <button className="btn">Save Facebook keys</button>
              {Object.keys(fbStored).length > 0 && <button className="btn-secondary" name="clear" value="1">Remove all</button>}
            </div>
          </form>
          <p className="muted text-xs">Keys are encrypted and never shown again. Leave a field blank to keep its value.</p>
        </section>

        <section className="card space-y-3 text-sm md:col-span-2">
          <h2>AI replies (Messenger inquiries)</h2>
          <p>
            When a message does not match the buttons or keywords (e.g. from an ad: &quot;interested po&quot;, &quot;may HMO ba?&quot;), the AI
            answers using only clinic info: fees, promo, hours, location, services, and encourages them to book. It never
            gives medical advice. Anything that looks like an emergency is passed to the doctor and staff right away.
          </p>
          <div>AI provider key: <b>{aiFromServer ? "Set (on server)" : aiReady ? "Set" : "Not set yet"}</b> · Used today: <b>{aiUsed}</b> / {aiLimit}</div>
          {aiLastError && (
            <div className="rounded bg-amber-50 p-2 text-amber-900">
              Last AI error: <b>{formatDateTime(new Date(aiLastError.at))}</b>: {aiErrorLabel(aiLastError.reason)}
            </div>
          )}
          {!aiFromServer && (
            <form action={saveAiApiKey} className="flex flex-wrap items-end gap-2">
              <div className="min-w-64 flex-1">
                <label className="label" htmlFor="apiKey">{aiReady ? "Replace the Anthropic API key" : "Paste the Anthropic API key (starts with sk-ant-)"}</label>
                <input id="apiKey" name="apiKey" type="text" autoComplete="off" spellCheck={false} style={{ WebkitTextSecurity: "disc" } as React.CSSProperties} data-1p-ignore data-lpignore="true" className="input" placeholder="sk-ant-..." required />
              </div>
              <button className="btn">Save key</button>
              {aiReady && (
                <button className="btn-secondary" name="clear" value="1" formNoValidate>Remove</button>
              )}
            </form>
          )}
          {!aiFromServer && <p className="muted text-xs">The key is encrypted in the database and never shown again.</p>}
          <form action={saveAiSettings} className="flex flex-wrap items-end gap-3">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="aiRepliesEnabled" defaultChecked={aiOn === "1"} disabled={!aiReady} /> Turn on AI replies
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="aiHealthInquiries" defaultChecked={aiHealth === "1"} /> Also answer questions about illnesses
              (no medical advice, invites them to book; the doctor is still notified)
            </label>
            <div>
              <label className="label" htmlFor="aiDailyLimit">Max AI replies per day</label>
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
              <input type="checkbox" name="aiKeywordFirst" defaultChecked={aiKeywordFirst !== "0"} /> Free reply (no AI) when the lead only replies MAKATI or
              ONLINE: the link is sent right away
            </label>
            <button className="btn">Save</button>
          </form>
          <p>
            <a className="underline" href="/settings/messenger/examples">Example replies for the AI →</a> Pick past staff replies
            so the AI copies your tone.
          </p>
          <p className="muted">When on, the Privacy Notice says that general messages are processed by an AI provider.</p>
          <p>
            <a className="btn inline-block" href="/settings/messenger/train">Train the AI →</a>{" "}
            <span className="muted">Chat with the AI to teach it information and how to answer, like with Meta AI.</span>
          </p>
          <p>
            <a className="btn-secondary inline-block" href="/settings/messenger/practice">Practice chat →</a>{" "}
            <span className="muted">Chat with the whole bot (AI, buttons and booking) as if you were a patient. Nothing is sent.</span>
          </p>
          {aiReady && (
            <div className="border-t border-slate-100 pt-3">
              <h3 className="mb-2 font-semibold">Test and compare the models first</h3>
              <AiTester savedModel={messengerModel(aiModel)} />
            </div>
          )}
        </section>

        <section className="card space-y-3 text-sm md:col-span-2">
          <h2>Auto-message to commenters (posts and ads)</h2>
          <p>
            When someone comments on a Page post or ad, they get one private message on Messenger. If they reply, the bot and
            AI take over, and the conversation shows in the Inbox. Only one message per person per post within 7 days.
          </p>
          <p className="muted">
            Needs: in the Meta app, subscribe the Page to <b>feed</b> (besides messages), and the pages_read_engagement permission
            (and pages_manage_engagement for public replies). Do not turn this on while Botcake is on, so messages are not doubled.
          </p>
          <form action={saveCommentSettings} className="space-y-2">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="commentRepliesEnabled" defaultChecked={commentOn === "1"} /> Turn on auto-message to commenters
            </label>
            <div>
              <label className="label" htmlFor="commentPrivateText">Private message on Messenger ({"{name}"} = commenter's name)</label>
              <textarea id="commentPrivateText" name="commentPrivateText" rows={3} maxLength={1000} className="input" defaultValue={commentPrivate} required />
            </div>
            <div>
              <label className="label" htmlFor="commentPublicText">Public reply to the comment (leave blank for none)</label>
              <input id="commentPublicText" name="commentPublicText" maxLength={500} className="input" defaultValue={commentPublic} />
            </div>
            <button className="btn">Save</button>
          </form>
        </section>

        <section id="botcake" className="card space-y-2 text-sm md:col-span-2">
          <h2>Botcake → AI replies</h2>
          <p>
            While waiting for Meta, Botcake can call this link to get an AI reply for questions Botcake does not know.
            The conversations are in the Inbox here. Replies have no AI label. AI replies above must be on.
          </p>
          {sp.botcake && <p className="rounded bg-green-50 p-2 text-green-800">Saved. ✅</p>}
          {bcUrl ? (
            <>
              <p>Link for Botcake (keep it secret: put it only in Botcake, never send it in a chat):</p>
              <input readOnly className="input w-full font-mono text-xs" value={bcUrl} />
              <p className="muted">
                In Botcake: &quot;Add a request for dynamic content&quot;, GET, this link, and Params <code>psid</code> = PSID and <code>text</code> = Last text input
                (pick with {"{ }"}). Botcake shows the answer as a message.
              </p>
              <p>
                Last Botcake call:{" "}
                {bcLast ? <b>{formatDateTime(new Date(bcLast.at))} ({bcLast.method}): {lastCallLabel(bcLast.result)}</b> : <b>none yet</b>}
              </p>
              <form action={saveAiFallbackText} className="space-y-1">
                <label className="label" htmlFor="aiFallbackText">Reply when the AI cannot answer (limit reached, out of credits, or an error)</label>
                <textarea id="aiFallbackText" name="aiFallbackText" rows={4} maxLength={900} className="input w-full" defaultValue={fallbackTemplate(aiFallback)} />
                <p className="muted">
                  You can use <code>{"{first_name}"}</code> (patient&apos;s name) and <code>{"{link}"}</code> (link to pick a date). Do not
                  put prices here that might change without being updated.
                </p>
                <button className="btn-secondary">Save reply</button>
              </form>
              <form action={saveOnlineReplyText} className="space-y-1">
                <label className="label" htmlFor="onlineReplyText">Reply when asked about online consults (online, video call, cannot come in)</label>
                <textarea id="onlineReplyText" name="onlineReplyText" rows={6} maxLength={900} className="input w-full" defaultValue={onlineReply} />
                <p className="muted">
                  You can use <code>{"{first_name}"}</code>, <code>{"{chat_fee}"}</code> and <code>{"{video_fee}"}</code> (from Settings › Online
                  consults), and <code>{"{link}"}</code> (short link to the consult form). Only used when online consults are open.
                </p>
                <button className="btn-secondary">Save reply</button>
              </form>
              <div className="flex gap-2">
                <form action={setBotcakeLink}><input type="hidden" name="on" value="1" /><button className="btn-secondary">Make a new link</button></form>
                <form action={setBotcakeLink}><input type="hidden" name="on" value="0" /><button className="btn-secondary">Turn off</button></form>
              </div>
            </>
          ) : (
            <form action={setBotcakeLink}><input type="hidden" name="on" value="1" /><button className="btn" disabled={aiOn !== "1" || !aiReady}>Make a link for Botcake</button></form>
          )}
        </section>

        <section id="convert" className="card space-y-2 text-sm md:col-span-2">
          <h2 className="font-semibold">Converting leads into consultations</h2>
          <p className="muted">
            The bot never gives treatment prices: Doc says them after the assessment. The clear offer is the consultation.
            You can use <code>{"{first_name}"}</code>, <code>{"{consult_fee}"}</code>, <code>{"{times}"}</code> (nearest free times),{" "}
            <code>{"{link}"}</code> (face-to-face booking) and <code>{"{konsulta_link}"}</code> (online consult). Lines that end up empty are left out.
          </p>
          <form action={saveConvertTexts} className="space-y-1">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="guideEnabled" value="1" defaultChecked={guideEnabled !== "0"} /> Guided chat: greeting, a question about the concern, 1 or 2
              relevant facts, then Makati or online, and then just one link
            </label>
            <label className="label" htmlFor="guideTeamGreetingText">First greeting from Doc&apos;s team</label>
            <textarea id="guideTeamGreetingText" name="guideTeamGreetingText" rows={4} maxLength={900} className="input w-full" defaultValue={guideTeamGreetingText} />
            <label className="label" htmlFor="guideDocGreetingText">First greeting from Doc directly (use only when Doc approved the wording)</label>
            <textarea id="guideDocGreetingText" name="guideDocGreetingText" rows={4} maxLength={900} className="input w-full" defaultValue={guideDocGreetingText} />
            <label className="flex items-center gap-2">
              <input type="checkbox" name="guideDocGreeting" value="1" defaultChecked={guideDocGreeting === "1"} /> Approved by Doc: all guided chat replies are in Doc&apos;s voice
            </label>
            <label className="label" htmlFor="valueReplyText">Reply when asked about treatment prices, number of sessions, or confinement</label>
            <textarea id="valueReplyText" name="valueReplyText" rows={8} maxLength={900} className="input w-full" defaultValue={valueReplyText} />
            <label className="label" htmlFor="valueReplyShortText">Shorter reply when the one above was already sent in the same chat</label>
            <textarea id="valueReplyShortText" name="valueReplyShortText" rows={4} maxLength={900} className="input w-full" defaultValue={valueReplyShortText} />
            <label className="label" htmlFor="leadNudge1Text">1st follow-up on Messenger (about 20 hours after the last message, if not booked yet)</label>
            <textarea id="leadNudge1Text" name="leadNudge1Text" rows={4} maxLength={900} className="input w-full" defaultValue={leadNudge1Text} />
            <label className="label" htmlFor="leadNudge2Text">2nd follow-up on day 3 (SMS or email only, if there is a number or email)</label>
            <textarea id="leadNudge2Text" name="leadNudge2Text" rows={4} maxLength={900} className="input w-full" defaultValue={leadNudge2Text} />
            <label className="flex items-center gap-2">
              <input type="checkbox" name="leadNudgesEnabled" value="1" defaultChecked={leadNudgesEnabled === "1"} /> Turn on automatic follow-up for leads who have not booked
            </label>
            <p className="muted">
              On Messenger, the Page can only message within 24 hours of the patient&apos;s last message, so day 3 is by SMS or email. Chats
              that came through Botcake cannot be reached by the app until Meta approves it: set up the follow-up in Botcake for now (see the SOP).
            </p>
            <button className="btn-secondary">Save</button>
          </form>
        </section>

        <section className="card space-y-2 text-sm md:col-span-2">
          <h2>Page webhook</h2>
          <p>
            Click this if messages are not arriving in the Inbox, or after changing the Page. It subscribes the Page again to
            messages, postbacks, referrals and echoes.
          </p>
          <form action={resubscribeWebhooks}>
            <button className="btn-secondary" disabled={!messengerConfigured()}>Resubscribe webhook</button>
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
  ai_off: "⚠️ AI did not answer: AI replies are off or there is no API key",
  cap: "⚠️ AI did not answer: today's limit was reached",
  ai_error: "❌ AI did not answer: there was an error (see \"Last AI error\" above)",
};

function lastCallLabel(result: string): string {
  if (result.startsWith("fallback:")) return FALLBACK_LABELS[result.slice(9)] ?? result;
  if (result.startsWith("missing:")) return `${LAST_CALL_LABELS.missing} (${result.slice(8)})`;
  return LAST_CALL_LABELS[result] ?? result;
}

const LAST_CALL_LABELS: Record<string, string> = {
  ok: "✅ AI answered",
  wrong_key: "❌ wrong key (the link in Botcake is old)",
  missing: "❌ empty variable",
  rate_limited: "⚠️ too many calls from one person",
  error: "❌ error in the app",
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
  if (reason === "cap") return "today's limit was reached (raise Max AI replies below)";
  if (/credit balance|billing|insufficient/i.test(reason)) return "the Anthropic account is out of credits (top up at console.anthropic.com → Billing)";
  if (/^api:401|authentication|invalid x-api-key/i.test(reason)) return "the AI API key is wrong or expired (replace it below)";
  if (/^api:429|rate.?limit/i.test(reason)) return "too many requests at once (rate limit); it recovers on its own";
  if (/^api:5\d\d|overloaded/i.test(reason)) return "the AI provider has a problem; it recovers on its own";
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
        A message from Facebook on {formatDateTime(bad)} was rejected because the App Secret is wrong. Paste the correct
        App Secret from Meta again (App settings → Basic → Show) and save.
      </p>
    );
  }
  if (ok) return <p className="rounded-lg bg-emerald-50 p-2 text-emerald-800">Last message from Facebook: {formatDateTime(ok)} ✓</p>;
  return <p className="muted">No message received from Facebook yet. Message the Page to test it.</p>;
}
