import { redis } from "./redis";
import type { WrongQuestion } from "./types";
import { advanceSchedule, isDue, nextReviewAt } from "./schedule";

const INDEX_KEY = "wq:index"; // sorted set，score = 建立時間
const itemKey = (id: string) => `wq:item:${id}`;

export async function saveQuestion(q: WrongQuestion): Promise<void> {
  const r = redis();
  await r
    .pipeline()
    .set(itemKey(q.id), q)
    .zadd(INDEX_KEY, { score: Date.parse(q.createdAt), member: q.id })
    .exec();
}

export async function getQuestion(id: string): Promise<WrongQuestion | null> {
  return (await redis().get<WrongQuestion>(itemKey(id))) ?? null;
}

export async function listQuestions(): Promise<WrongQuestion[]> {
  const r = redis();
  const ids = await r.zrange<string[]>(INDEX_KEY, 0, -1, { rev: true });
  if (ids.length === 0) return [];
  const items = await r.mget<(WrongQuestion | null)[]>(...ids.map(itemKey));
  return items.filter((x): x is WrongQuestion => x !== null);
}

export async function deleteQuestion(id: string): Promise<void> {
  await redis().pipeline().del(itemKey(id)).zrem(INDEX_KEY, id).exec();
}

/**
 * 挑選下一題複習：
 * 預設只出「今天該複習」的題目（依 0／1／3／7 天排程），越早到期越優先、答錯的優先。
 * mode = "all" 時從所有未精熟的題目中挑（自由練習）。
 */
export function pickForReview(
  all: WrongQuestion[],
  opts: { subject?: string; excludeId?: string; mode?: "due" | "all" } = {},
): WrongQuestion | null {
  let pool = all.filter(
    (q) =>
      (!opts.subject || q.subject === opts.subject) &&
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
