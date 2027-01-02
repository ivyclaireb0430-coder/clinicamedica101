import { requirePermission } from "@/lib/session";
import { BackLink, PageHeader } from "@/components/ui";
import { aiApiKey } from "@/lib/messenger/ai-context";
import { db } from "@/lib/db";
import { unfilledBlanks } from "@/lib/scripts";
import { PracticeChat } from "./PracticeChat";

export default async function PracticeChatPage() {
  await requirePermission("settings:manage");
  const aiReady = Boolean(await aiApiKey());
  // [link] is filled in automatically; other [brackets] are blanks the clinic still has to fill.
  const scripts = await db.script.findMany({ select: { key: true, title: true, body: true }, orderBy: { key: "asc" } });
  const blanks = scripts
    .map((s) => ({ title: s.title, blanks: unfilledBlanks(s.body).filter((b) => b !== "[link]") }))
    .filter((s) => s.blanks.length > 0);
  return (
    <>
      <BackLink href="/settings/messenger" label="Messenger & reminders" />
      <PageHeader title="Practice chat (Messenger bot at AI)" />
      {blanks.length > 0 && (
        <section className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-semibold">Some scripts have blanks that are not filled in yet. Patients will see them unless fixed:</p>
          <ul className="mt-1 list-disc pl-5">
            {blanks.map((b) => (
              <li key={b.title}>{b.title}: {b.blanks.join(", ")}</li>
            ))}
          </ul>
          <a className="underline" href="/scripts">Fix in Scripts →</a>
        </section>
      )}
      <section className="card mb-4 space-y-1 text-sm">
        <p>
          Chat with the bot as if you were a patient, including the buttons and booking. It answers exactly as it would on Messenger, using
          the current scripts, prices, schedule and example replies.
        </p>
        <p className="muted">
          This is practice only: nothing is sent to Facebook and no appointment or lead is saved. The yellow lines
          say what the app would have done (e.g. notify the doctor).
        </p>
        <p>
          Want to change a reply? <a className="underline" href="/settings/messenger/train">Train the AI →</a>
        </p>
      </section>
      <section className="card">
        <PracticeChat aiReady={aiReady} />
      </section>
    </>
  );
}
