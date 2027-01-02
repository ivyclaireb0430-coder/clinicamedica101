import { requirePermission } from "@/lib/session";
import { BackLink, PageHeader } from "@/components/ui";
import { aiApiKey, loadLessons } from "@/lib/messenger/ai-context";
import { deleteAiLesson } from "../../actions";
import { TrainerChat } from "./TrainerChat";

export default async function TrainAiPage() {
  await requirePermission("settings:manage");
  const [aiReady, lessons] = await Promise.all([aiApiKey().then(Boolean), loadLessons()]);
  return (
    <>
      <BackLink href="/settings/messenger" label="Messenger & reminders" />
      <PageHeader title="Train the AI" />
      <section className="card mb-4 space-y-1 text-sm">
        <p>
          Chat with the AI to teach it: facts about the clinic and how you want it to answer. When it learns
          something, press <b>Remember</b> and it will use it in Messenger replies. You can also ask &quot;how would you answer
          ...&quot; to see the exact reply it would give.
        </p>
        <p className="muted">
          It can never override the safety rules: it will not give a diagnosis or medicine, and emergencies still go to the doctor.
          Nothing is sent to patients from here.
        </p>
      </section>
      <section className="card mb-4">
        {aiReady ? <TrainerChat /> : <p className="text-sm">No AI API key yet. Add it first in <a className="underline" href="/settings/messenger">Messenger settings</a>.</p>}
      </section>
      <section className="card text-sm">
        <h2 className="mb-2 font-semibold">What the AI has learned ({lessons.length})</h2>
        {lessons.length === 0 && <p className="muted">Nothing yet. Lessons you press &quot;Remember&quot; on will show here.</p>}
        <ul className="divide-y divide-slate-100">
          {lessons.map((l) => (
            <li key={l.id} className="flex items-start gap-2 py-2">
              <span className="mt-0.5 rounded bg-slate-100 px-1.5 text-[11px]">{l.kind === "FACT" ? "Information" : "How to answer"}</span>
              <span className="flex-1">{l.text}</span>
              <form action={deleteAiLesson}>
                <input type="hidden" name="id" value={l.id} />
                <button className="text-xs text-red-700 underline">Remove</button>
              </form>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
