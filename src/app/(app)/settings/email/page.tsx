import { requirePermission } from "@/lib/session";
import { BackLink, PageHeader } from "@/components/ui";
import { SMTP_PRESETS, loadBrevo, loadSmtp } from "@/lib/email";
import { saveBrevoSettings, saveSmtpSettings, sendTestEmail } from "../actions";

export default async function EmailSettings({ searchParams }: { searchParams: Promise<{ saved?: string; test?: string; error?: string }> }) {
  await requirePermission("settings:manage");
  const sp = await searchParams;
  const cfg = await loadSmtp();
  const brevo = await loadBrevo();
  return (
    <>
      <BackLink href="/settings" label="Settings" />
      <PageHeader title="Email (sending reminders)" />
      {sp.saved && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Saved. Try it below with a test email.</p>}
      {sp.test === "ok" && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Test email sent. Check the inbox.</p>}
      {sp.error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{sp.error}</p>}

      <section className="card mb-4 space-y-3 text-sm">
        <p>
          Emails to patients (appointment reminders) and alerts to the doctor are sent from here. When this is set, it is
          used. If not, the connected Google account is used.
        </p>
        <div>Status: <b>{brevo ? `Using Brevo: ${brevo.from}` : cfg ? `Set: ${cfg.user} (${cfg.host}:${cfg.port})` : "Not set yet"}</b></div>
        <p className="muted">
          DigitalOcean blocks ports 25, 465 and 587. For GoDaddy, choose &quot;Other&quot; and use
          smtpout.secureserver.net port <b>3535</b>. If it still fails, use Brevo below.
        </p>
        <form action={saveSmtpSettings} className="grid gap-2 md:grid-cols-2">
          <div className="md:col-span-2">
            <label className="label" htmlFor="preset">Where the email is hosted</label>
            <select id="preset" name="preset" className="input" defaultValue={cfg ? (cfg.host === SMTP_PRESETS.godaddy.host ? "godaddy" : cfg.host === SMTP_PRESETS.godaddy365.host ? "godaddy365" : "custom") : "godaddy365"}>
              {Object.entries(SMTP_PRESETS).map(([k, p]) => (
                <option key={k} value={k}>{p.label}</option>
              ))}
              <option value="custom">Other (enter the server and port below)</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="user">Email address</label>
            <input id="user" name="user" type="email" className="input" autoComplete="off" defaultValue={cfg?.user ?? "doctor@clinicamedica101.org"} required />
          </div>
          <div>
            <label className="label" htmlFor="pass">Email password {cfg ? "(leave blank to keep)" : ""}</label>
            <input id="pass" name="pass" type="text" className="input" autoComplete="off" spellCheck={false} style={{ WebkitTextSecurity: "disc" } as React.CSSProperties} data-1p-ignore data-lpignore="true" />
          </div>
          <div>
            <label className="label" htmlFor="fromName">Sender name</label>
            <input id="fromName" name="fromName" className="input" defaultValue={cfg?.fromName ?? "Clinica Medica 101"} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label" htmlFor="host">Server (if &quot;Other&quot;)</label>
              <input id="host" name="host" className="input" defaultValue={cfg?.host ?? ""} placeholder="smtp.example.com" />
            </div>
            <div>
              <label className="label" htmlFor="port">Port</label>
              <input id="port" name="port" type="number" className="input" defaultValue={cfg?.port ?? 587} />
            </div>
          </div>
          <div className="flex flex-wrap gap-2 md:col-span-2">
            <button className="btn">Save</button>
            {cfg && <button className="btn-secondary" name="clear" value="1" formNoValidate>Remove</button>}
          </div>
        </form>
        <p className="muted text-xs">The password is encrypted and never shown again.</p>
      </section>

      <section className="card mb-4 space-y-3 text-sm">
        <h2>Brevo (if SMTP is blocked)</h2>
        <p>
          A free email service (up to 300 emails a day) that goes over HTTPS, so DigitalOcean does not block it.
          The sender stays doctor@clinicamedica101.org once the domain is verified in Brevo. When this is set, it is used.
        </p>
        <form action={saveBrevoSettings} className="grid gap-2 md:grid-cols-2">
          <div>
            <label className="label" htmlFor="from">Sender email</label>
            <input id="from" name="from" type="email" className="input" defaultValue={brevo?.from ?? "doctor@clinicamedica101.org"} required />
          </div>
          <div>
            <label className="label" htmlFor="brevoName">Sender name</label>
            <input id="brevoName" name="fromName" className="input" defaultValue={brevo?.fromName ?? "Clinica Medica 101"} />
          </div>
          <div className="md:col-span-2">
            <label className="label" htmlFor="apiKey">Brevo API key (starts with xkeysib-) {brevo ? "(leave blank to keep)" : ""}</label>
            <input id="apiKey" name="apiKey" type="text" className="input" autoComplete="off" spellCheck={false} style={{ WebkitTextSecurity: "disc" } as React.CSSProperties} data-1p-ignore data-lpignore="true" />
          </div>
          <div className="flex gap-2 md:col-span-2">
            <button className="btn">Save Brevo</button>
            {brevo && <button className="btn-secondary" name="clear" value="1" formNoValidate>Remove</button>}
          </div>
        </form>
      </section>

      {(cfg || brevo) && (
        <section className="card mb-4 space-y-2 text-sm">
          <h2>Test</h2>
          <form action={sendTestEmail} className="flex flex-wrap items-end gap-2">
            <div className="min-w-64 flex-1">
              <label className="label" htmlFor="to">Send the test email to</label>
              <input id="to" name="to" type="email" className="input" required placeholder="your personal email" />
            </div>
            <button className="btn-secondary">Send test</button>
          </form>
        </section>
      )}

      <section className="card space-y-1 text-sm">
        <h2>If it does not work (GoDaddy Microsoft 365)</h2>
        <p>
          SMTP is usually off for Microsoft 365 bought through GoDaddy. When the error says SMTP is off, turn on
          <b> Authenticated SMTP</b> for this mailbox in the Microsoft 365 admin center (Users → choose the mailbox → Mail → Manage email
          apps). If 2-step verification is on, create an <b>app password</b> and enter that here.
        </p>
      </section>
    </>
  );
}
