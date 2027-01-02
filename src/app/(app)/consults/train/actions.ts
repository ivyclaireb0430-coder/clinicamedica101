"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/session";
import { redact } from "@/lib/messenger/ai";
import { aiApiKey } from "@/lib/messenger/ai-context";
import { CONSULT_LESSON_KINDS, decideConsultReply, medicineProblems, type ConsultLessonText } from "@/lib/consult/ai";
import { docTrainerTurn } from "@/lib/consult/trainer";
import { consultDoctorName, consultProfile, loadConsultLessons, MAX_CONSULT_LESSONS, takeConsultQuota } from "@/lib/consult/store";

const line = z.object({ from: z.enum(["doctor", "ai"]), text: z.string().max(8000) });

export type DocTurnResult = {
  error?: string;
  reply?: string;
  lessons?: ConsultLessonText[];
  preview?: { patientMessage: string; reply?: string; note?: string };
};

export async function trainDocAiTurn(input: { history: unknown }): Promise<DocTurnResult> {
  await requirePermission("consult:train");
  const history = z.array(line).min(1).max(60).safeParse(input.history);
  if (!history.success || history.data.at(-1)?.from !== "doctor") return { error: "Type a message." };
  const apiKey = await aiApiKey();
  if (!apiKey) return { error: "No AI API key yet. Add it first in Messenger settings." };
  if (!(await takeConsultQuota())) return { error: "The daily AI limit for online consults has been reached (Settings → Online consults)." };
  const [doctorName, lessons] = await Promise.all([consultDoctorName(), loadConsultLessons()]);
  const known = lessons.map((l) => ({ kind: l.kind, text: l.text }));
  const turn = await docTrainerTurn({ doctorName, lessons: known, history: history.data, apiKey });
  if (!turn) return { error: "The AI did not answer (error or timeout). Try again." };
  let preview: DocTurnResult["preview"];
  if (turn.tryMessage) {
    // The real patient-chat path, with all its safety checks, on a test patient.
    const profile = await consultProfile({ firstName: "Juan", birthDate: null, sex: null });
    const d = await decideConsultReply({ text: turn.tryMessage, profile, history: [{ from: "patient", text: turn.tryMessage }], apiKey });
    preview =
      d.kind === "emergency"
        ? { patientMessage: turn.tryMessage, reply: d.reply, note: "Emergency: the AI stops, the patient sees this, and Doc gets an email." }
        : d.kind === "failed"
          ? { patientMessage: turn.tryMessage, reply: d.reply, note: "The AI did not answer; this is the safe reply the patient would see." }
          : { patientMessage: turn.tryMessage, reply: d.reply, note: d.filtered ? "Blocked by the safety filter (mentions a medicine, dose or diagnosis), so this is the safe reply." : undefined };
  }
  return { reply: turn.reply, lessons: turn.lessons, preview };
}

export async function saveDocLesson(input: { kind: string; text: string }) {
  const user = await requirePermission("consult:train");
  const parsed = z.object({ kind: z.enum(CONSULT_LESSON_KINDS), text: z.string().trim().min(3).max(400) }).safeParse(input);
  if (!parsed.success) return { error: "Could not save the lesson." };
  if (medicineProblems(parsed.data.text).length) return { error: "Medicines and doses cannot be taught to the AI. Only Doc prescribes." };
  if ((await db.consultLesson.count()) >= MAX_CONSULT_LESSONS) {
    return { error: `All ${MAX_CONSULT_LESSONS} lesson slots are full. Remove old or duplicate ones in the list below, or combine them into one lesson.` };
  }
  const lesson = await db.consultLesson.create({ data: { kind: parsed.data.kind, text: redact(parsed.data.text) } });
  await audit({ userId: user.id, action: "CREATE", entity: "ConsultLesson", entityId: lesson.id });
  revalidatePath("/consults/train");
  return { id: lesson.id };
}

export async function deleteDocLesson(formData: FormData) {
  const user = await requirePermission("consult:train");
  const id = z.string().min(1).parse(formData.get("id"));
  await db.consultLesson.deleteMany({ where: { id } });
  await audit({ userId: user.id, action: "DELETE", entity: "ConsultLesson", entityId: id });
  revalidatePath("/consults/train");
}
