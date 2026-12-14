import type { WrongQuestion } from "./types";
import { advanceSchedule, isDue, nextReviewAt } from "./schedule";

// 這個檔案只放不依賴伺服器的純邏輯，前端（複習頁）和 API 共用。

export function hasAnswer(q: WrongQuestion): boolean {
  return q.options.length > 0 ? (q.correctOptions?.length ?? 0) > 0 : Boolean(q.answerText?.trim());
}

export const normalizeAnswer = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .replace(/[。．.，,]$/, "")
    .toLowerCase();

/** 選擇題對答案：選的選項與正確選項完全相同才算對。 */
export function isChoiceCorrect(q: WrongQuestion, selected: number[]): boolean {
  const picked = [...new Set(selected.map(Number))].sort((a, b) => a - b);
  const answer = q.correctOptions ?? [];
  return picked.length === answer.length && picked.every((v, i) => v === answer[i]);
}

/** project 為空表示全部；"none" 表示未分類。 */
export function inProject(q: WrongQuestion, project?: string): boolean {
  if (!project) return true;
  if (project === "none") return !q.projectId;
  return q.projectId === project;
}

/**
 * 挑選下一題複習：
 * 預設只出「今天該複習」的題目（依 0／1／3／7 天排程），越早到期越優先、答錯的優先。
 * mode = "all" 時從所有未精熟的題目中挑（自由練習）。
 */
export function pickForReview(
  all: WrongQuestion[],
  opts: { subject?: string; project?: string; excludeId?: string; mode?: "due" | "all" } = {},
): WrongQuestion | null {
  let pool = all.filter(
    (q) =>
      (!opts.subject || q.subject === opts.subject) &&
      inProject(q, opts.project) &&
      (opts.mode === "all" ? !q.mastered : isDue(q)),
  );
  if (pool.length > 1 && opts.excludeId) {
    pool = pool.filter((q) => q.id !== opts.excludeId);
  }
  if (pool.length === 0) return null;

  const now = Date.now();
  const scored = pool.map((q) => {
    let score = 0;
    const due = nextReviewAt(q);
    if (due !== null) score += Math.min((now - due) / 3_600_000, 24 * 30); // 逾期越久越優先
    if (q.lastResult === "wrong") score += 100;
    const accuracy = q.reviewCount ? q.correctCount / q.reviewCount : 0;
    score += (1 - accuracy) * 50;
    score += Math.random() * 20;
    return { q, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].q;
}

/** 記錄一次作答結果，並依 0／1／3／7 天排程推進。完成第 7 天的複習即「已精熟」。 */
export function withReview(q: WrongQuestion, correct: boolean): WrongQuestion {
  const streak = correct ? (q.streak ?? 0) + 1 : 0;
  const scheduled = advanceSchedule(q, correct);
  return {
    ...scheduled,
    reviewCount: q.reviewCount + 1,
    correctCount: q.correctCount + (correct ? 1 : 0),
    lastReviewedAt: new Date().toISOString(),
    lastResult: correct ? "correct" : "wrong",
    streak,
    mastered: scheduled.mastered,
  };
}
