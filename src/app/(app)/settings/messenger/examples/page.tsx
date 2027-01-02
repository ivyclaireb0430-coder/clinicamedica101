import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { decrypt, decryptOptional } from "@/lib/crypto";
import { messengerConfigured } from "@/lib/messenger/meta";
import { formatDate } from "@/lib/time";
import { BackLink, PageHeader } from "@/components/ui";
import { collectAiExamples, setAiExample } from "../../actions";

export default async function AiExamplesPage({ searchParams }: { searchParams: Promise<{ added?: string; fb_error?: string; show?: string }> }) {
  await requirePermission("settings:manage");
  const sp = await searchParams;
  const showApproved = sp.show === "approved";
  const [rows, approvedCount, pendingCount] = await Promise.all([
    db.aiExample.findMany({ where: { approved: showApproved }, orderBy: { repliedAt: "desc" }, take: 100 }),
    db.aiExample.count({ where: { approved: true } }),
    db.aiExample.count({ where: { approved: false } }),
  ]);

  return (
    <>
      <BackLink href="/settings/messenger" label="Messenger & reminders" />
      <PageHeader title="Example replies for the AI" />
      {sp.added && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Found {sp.added} new replies to review.</p>}
      {sp.fb_error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Facebook: {sp.fb_error}</p>}

      <section className="card mb-4 space-y-2 text-sm">
        <p>
          The AI copies the tone and style of the replies you <b>approve</b> here (up to the 25 newest).
          Only the tone is copied. Prices, promos and hours still come from Settings. Patient names, mobile numbers,
          emails and links are removed, and bot replies or replies with medicine advice are never collected.
        </p>
        <form action={collectAiExamples} className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="facebook" defaultChecked={messengerConfigured()} disabled={!messengerConfigured()} />
            Include older conversations on the Facebook Page
          </label>
          <button className="btn">Collect past replies</button>
        </form>
      </section>

      <div className="mb-3 flex gap-2 text-sm">
        <a href="/settings/messenger/examples" className={showApproved ? "btn-secondary" : "btn"}>To review ({pendingCount})</a>
        <a href="/settings/messenger/examples?show=approved" className={showApproved ? "btn" : "btn-secondary"}>Used by the AI ({approvedCount})</a>
      </div>

      {rows.length === 0 && <p className="muted text-sm">Nothing here yet.</p>}
      <div className="space-y-2">
        {rows.map((r) => {
          const q = decryptOptional(r.questionEnc);
          return (
            <div key={r.id} className="card space-y-2 text-sm">
              {q && <p className="whitespace-pre-wrap text-slate-500">Pasyente: {q}</p>}
              <p className="whitespace-pre-wrap">Clinic: {decrypt(r.replyEnc)}</p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="muted text-xs">
                  {r.source === "FACEBOOK" ? "Facebook Page" : "Inbox"}
                  {r.repliedAt ? ` · ${formatDate(r.repliedAt)}` : ""}
                </span>
                <form action={setAiExample}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="op" value={r.approved ? "unapprove" : "approve"} />
                  <button className={r.approved ? "btn-secondary" : "btn"}>{r.approved ? "Stop using" : "Use"}</button>
                </form>
                <form action={setAiExample}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="op" value="delete" />
                  <button className="btn-secondary">Delete</button>
                </form>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
