import type { VariantContent, WrongQuestion } from "./types";
import { isVisible, splitFigures } from "./figures";
import { hasAnswer } from "./review-logic";
import { isDue, nextReviewAt, stageOf, TOTAL_STAGES } from "./schedule";

// 這個檔案只放不依賴伺服器的純邏輯，前端和 API 共用。

/** 最後一次複習（第 7 天）改出類似題，確認學生是真的會，不是記得答案。 */
const VARIANT_STAGE = TOTAL_STAGES - 1;

/** 題目本身的圖（不含選項的圖和使用者刪掉的圖）。 */
export function mainFigures(q: WrongQuestion) {
  return splitFigures(q.options, q.figures ?? []).main.filter(isVisible);
}

// 國語應用文（書信、柬帖、稱謂、題辭）的用語規矩很細，AI 出題容易教錯觀念，一律出原題
const PRACTICAL_CHINESE_RE = /應用文|書信|柬帖|稱謂|提稱|請安|啟封|緘封|題辭|對聯|敬辭|謙辭/;

function isPracticalChinese(q: WrongQuestion): boolean {
  return /國語|國文/.test(q.subject) && PRACTICAL_CHINESE_RE.test([q.topic, ...q.keyConcepts].join(" "));
}

/** 這次複習要不要改出類似題。 */
export function shouldUseVariant(q: WrongQuestion): boolean {
  return !isPracticalChinese(q) && q.variant?.status === "ready" && stageOf(q) === VARIANT_STAGE && isDue(q);
}

/** 需要先準備類似題的題目，越早到期越前面。 */
export function needingVariant(all: WrongQuestion[]): WrongQuestion[] {
  return all
    .filter((q) => stageOf(q) === VARIANT_STAGE && (!q.variant || q.variant.status === "used") && !q.mastered && hasAnswer(q) && !isPracticalChinese(q))
    .sort((a, b) => (nextReviewAt(a) ?? 0) - (nextReviewAt(b) ?? 0));
}

/** 類似題做過了，之後再複習要換一題新的。 */
export function withVariantUsed(q: WrongQuestion): WrongQuestion {
  return q.variant?.status === "ready" ? { ...q, variant: { ...q.variant, status: "used" } } : q;
}

/**
 * 把類似題換成一般題目的格式，沿用原本顯示題目和批改的程式；沒有類似題時回傳 null。只用來顯示，不能存檔。
 * createdAt 指定哪一題類似題（可以是上一題做過的）；沒有指定就是目前這題。
 */
export function variantQuestion(q: WrongQuestion, createdAt?: unknown): WrongQuestion | null {
  const v = typeof createdAt === "string" ? [q.variant, q.pastVariant].find((x) => x?.createdAt === createdAt) : q.variant;
  if (!v || v.status === "failed") return null;
  const { questionText, options, multipleAnswers, correctOptions, answerText, explanation, usesFigure } = v;
  return {
    ...q,
    questionText,
    options,
    multipleAnswers,
    correctOptions,
    answerText,
    explanation,
    explanationPhoto: undefined,
    explanationStale: false,
    figures: usesFigure ? mainFigures(q).map((f) => ({ ...f, option: -1 })) : [],
  };
}

/** 題目、答案或圖改過後，依舊內容出的類似題就不能用了。 */
export function isVariantOutdated(before: WrongQuestion, after: WrongQuestion): boolean {
  const key = (q: WrongQuestion) =>
    JSON.stringify([q.questionText, q.options, q.correctOptions, q.multipleAnswers, q.answerText, q.figures]);
  return key(before) !== key(after);
}

/** 沒有沿用原圖的題目，文字裡不該提到圖（學生會看不到）。 */
function mentionsFigure(v: Pick<VariantContent, "questionText" | "options">): boolean {
  return [v.questionText, ...v.options].some((t) => /[［\[]\s*[圖表]|[如下上附右左][圖表]|(?:圖|(?<!代)表)\s*[（(]?\s*[0-9０-９]/.test(t));
}

/** 出好的題目格式是否完整，可以送去驗算。 */
export function isWellFormed(original: WrongQuestion, v: VariantContent): boolean {
  if (!v.questionText.trim() || !v.explanation.trim()) return false;
  if (v.options.length !== original.options.length) return false;
  if (new Set(v.options.map((o) => o.trim())).size !== v.options.length) return false;
  if (v.options.length ? v.correctOptions.length === 0 : !v.answerText.trim()) return false;
  if (v.options.length && !v.multipleAnswers && v.correctOptions.length !== 1) return false;
  return v.usesFigure ? mainFigures(original).length > 0 : !mentionsFigure(v);
}
