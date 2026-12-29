import { readImage } from "./blob";
import { checkVariant, checkVariantExplanation, createVariant, gradeTextAnswer } from "./recognize";
import { redis } from "./redis";
import { isChoiceCorrect, normalizeAnswer } from "./review-logic";
import { getQuestion, listQuestions, saveQuestion } from "./store";
import type { VariantContent, WrongQuestion } from "./types";
import { isVariantOutdated, isWellFormed, mainFigures, needingVariant, variantQuestion } from "./variant";

const BATCH = 4; // 每次最多準備幾題
const LOCK_SECONDS = 3 * 3600; // 同一題不會同時出兩次；連線失敗時也隔一段時間才再試
const RETRY_BEFORE_MS = 130_000; // 超過這個時間就不再重出，避免函式逾時

/** 獨立重算的答案和出題時的答案是否一致。 */
async function sameAnswer(v: VariantContent, check: Pick<VariantContent, "correctOptions" | "answerText">) {
  if (v.options.length) return isChoiceCorrect({ correctOptions: v.correctOptions } as WrongQuestion, check.correctOptions);
  if (normalizeAnswer(v.answerText) === normalizeAnswer(check.answerText)) return true;
  const grade = await gradeTextAnswer({
    questionText: v.questionText,
    answerText: v.answerText,
    studentAnswer: check.answerText,
  });
  return grade.correct;
}

/** 出一題類似題，再另外請 AI 在不知道答案的情況下重算，最後檢查詳解；有一關沒過就重出一次，還是不行回傳 null。 */
async function makeVariant(q: WrongQuestion): Promise<VariantContent | null> {
  const started = Date.now();
  const image = await readImage(q);
  const previous = variantQuestion(q); // 做過的類似題，新的不能和它一樣
  const canUseFigure = mainFigures(q).length > 0;
  if (canUseFigure && !image) throw new Error("讀不到原始照片"); // 不記成出不了，之後再試
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0 && Date.now() - started > RETRY_BEFORE_MS) break;
    const v = await createVariant(q, canUseFigure, image, previous);
    if (!v) return null; // 這題不適合改成類似題
    if (!isWellFormed(q, v)) continue;
    const check = await checkVariant(v, v.usesFigure ? image : undefined);
    if (check.problem) {
      console.warn("類似題驗算發現問題", q.id, check.problem);
      continue;
    }
    if (!(await sameAnswer(v, check))) {
      console.warn("類似題兩次答案不一致", q.id);
      continue;
    }
    const mistake = await checkVariantExplanation(v, v.usesFigure ? image : undefined);
    if (!mistake) return v;
    console.warn("類似題詳解有誤", q.id, mistake);
  }
  return null;
}

/** 替一題準備類似題；已經有還沒做過的就不用。 */
export async function prepareVariant(q: WrongQuestion): Promise<void> {
  if (needingVariant([q]).length === 0) return;
  const locked = await redis().set(`wq:variant-lock:${q.id}:${q.variant?.createdAt ?? ""}`, 1, { nx: true, ex: LOCK_SECONDS });
  if (!locked) return;
  const content = await makeVariant(q);
  // 出題要花一點時間，存檔前重新讀一次；期間題目改過就不用這一份
  const latest = await getQuestion(q.id);
  if (!latest || (latest.variant && latest.variant.status !== "used") || isVariantOutdated(q, latest)) return;
  const createdAt = new Date().toISOString();
  await saveQuestion({
    ...latest,
    variant: content ? { status: "ready", createdAt, ...content } : { status: "failed", createdAt },
    pastVariant: latest.variant,
  });
}

/** 替快到第 7 天複習的題目先準備好類似題（每小時的排程在背景呼叫）。 */
export async function prepareVariants(): Promise<void> {
  const batch = needingVariant(await listQuestions()).slice(0, BATCH);
  await Promise.all(batch.map((q) => prepareVariant(q).catch((err) => console.error("準備類似題失敗", q.id, err))));
}

/** 使用者回報類似題有問題：之後改回出原題。 */
export async function reportVariant(id: string): Promise<WrongQuestion | null> {
  const q = await getQuestion(id);
  if (!q?.variant || !variantQuestion(q)) return q;
  const updated = { ...q, variant: { ...q.variant, status: "reported" } } as WrongQuestion;
  await saveQuestion(updated);
  return updated;
}
