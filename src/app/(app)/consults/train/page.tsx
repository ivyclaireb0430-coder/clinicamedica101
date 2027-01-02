import { requirePermission } from "@/lib/session";
import { BackLink, PageHeader } from "@/components/ui";
import { aiApiKey } from "@/lib/messenger/ai-context";
import { consultDoctorName, loadConsultLessons, MAX_CONSULT_LESSONS } from "@/lib/consult/store";
import { editLessonStart } from "../actions";
import { deleteDocLesson } from "./actions";
import { DocTrainerChat } from "./DocTrainerChat";

const KIND_LABELS: Record<string, string> = { STYLE: "Doc's style", QUESTION: "Doc's question", DIAGNOSIS: "Doc's diagnosis", ADVICE: "General advice", FACT: "Information" };

export default async function DocTrainPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  await requirePermission("consult:train");
  const { from } = await searchParams;
  const [aiReady, lessons, doctor] = await Promise.all([aiApiKey().then(Boolean), loadConsultLessons(), consultDoctorName()]);
  const starter = from ? (await editLessonStart(from)).text : undefined;
  const order = ["STYLE", "QUESTION", "DIAGNOSIS", "ADVICE", "FACT"];
  const sorted = [...lessons].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  return (
    <>
      <BackLink href="/consults" label="Online consults" />
      <PageHeader title="Train Doc AI" />
      <section className="card mb-4 space-y-1 text-sm">
        <p>
          This is where the AI assistant learns to talk and ask questions like <b>{doctor}</b>. Just chat: paste sample replies, the questions Doc always
          asks, and Doc&apos;s general advice. When it learns something, press <b>Remember</b>. You can also ask &quot;how would you answer ...&quot;
          to see the exact reply it would give a patient.
        </p>
        <p className="muted">
          It cannot be taught medicines, doses or diagnoses: only {doctor} prescribes, in &quot;For Doc&quot;. Nothing is sent to patients from here.
        </p>
      </section>
      <section className="card mb-4">
        {aiReady ? <DocTrainerChat doctor={doctor} starter={starter} /> : <p className="text-sm">No AI API key yet. Add it first in <a className="underline" href="/settings/messenger">Messenger settings</a>.</p>}
      </section>
      <section className="card text-sm">
        <h2 className="mb-2 font-semibold">What the AI has learned ({lessons.length} / {MAX_CONSULT_LESSONS})</h2>
        {lessons.length >= MAX_CONSULT_LESSONS - 30 && (
          <p className="mb-2 rounded bg-amber-50 p-2 text-amber-900">
            Almost or already full. Remove old, wrong or duplicate lessons, or combine related ones (e.g. one lesson per concern) to make room for new ones.
          </p>
        )}
        {lessons.length === 0 && <p className="muted">Nothing yet. Lessons you press &quot;Remember&quot; on will show here.</p>}
        <ul className="divide-y divide-slate-100">
          {sorted.map((l) => (
            <li key={l.id} className="flex items-start gap-2 py-2">
              <span className="mt-0.5 whitespace-nowrap rounded bg-slate-100 px-1.5 text-[11px]">{KIND_LABELS[l.kind] ?? l.kind}</span>
              <span className="flex-1">{l.text}</span>
              <form action={deleteDocLesson}>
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
