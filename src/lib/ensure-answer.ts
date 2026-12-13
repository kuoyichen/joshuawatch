import { readImage } from "./blob";
import { solveQuestion } from "./recognize";
import { saveQuestion } from "./store";
import type { WrongQuestion } from "./types";

export function hasAnswer(q: WrongQuestion): boolean {
  return q.options.length > 0 ? (q.correctOptions?.length ?? 0) > 0 : Boolean(q.answerText?.trim());
}

/** 舊錯題沒有答案時，請 Claude 解題並存回去。 */
export async function ensureAnswer(q: WrongQuestion): Promise<WrongQuestion> {
  if (hasAnswer(q)) return q;
  const image = await readImage(q);
  const sol = await solveQuestion({ questionText: q.questionText, options: q.options, image });
  const updated: WrongQuestion = { ...q, ...sol };
  await saveQuestion(updated);
  return updated;
}
