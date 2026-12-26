import { readImage } from "./blob";
import { solveQuestion, type ImageMediaType } from "./recognize";
import { getQuestion, saveQuestion } from "./store";
import { hasAnswer } from "./review-logic";
import type { WrongQuestion } from "./types";

export { hasAnswer };

/** 錯題沒有答案時，請 Claude 解題並存回去。 */
export async function ensureAnswer(
  q: WrongQuestion,
  image?: { base64: string; mediaType: ImageMediaType },
): Promise<WrongQuestion> {
  if (hasAnswer(q)) return q;
  const img = image ?? (await readImage(q));
  const sol = await solveQuestion({ questionText: q.questionText, options: q.options, image: img });
  // 解題要花一點時間，期間這題可能被修改或已經有答案了，存檔前重新讀一次
  const latest = (await getQuestion(q.id)) ?? q;
  if (hasAnswer(latest)) return latest;
  const updated: WrongQuestion = {
    ...latest,
    ...sol,
    // 使用者自己拍的詳解不能被 AI 寫的蓋掉
    ...(latest.explanationPhoto && { explanation: latest.explanation }),
  };
  await saveQuestion(updated);
  return updated;
}
