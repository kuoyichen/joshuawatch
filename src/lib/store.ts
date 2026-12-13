import { redis } from "./redis";
import type { WrongQuestion } from "./types";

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
 * 未精熟的題目優先；從沒複習過的最優先，其次是上次答錯、
 * 再來是最久沒複習的。加入一點隨機性避免每次都同一題。
 */
export function pickForReview(
  all: WrongQuestion[],
  opts: { subject?: string; excludeId?: string; includeMastered?: boolean } = {},
): WrongQuestion | null {
  let pool = all.filter(
    (q) =>
      (!opts.subject || q.subject === opts.subject) &&
      (opts.includeMastered || !q.mastered),
  );
  if (pool.length > 1 && opts.excludeId) {
    pool = pool.filter((q) => q.id !== opts.excludeId);
  }
  if (pool.length === 0) return null;

  const now = Date.now();
  const scored = pool.map((q) => {
    let score = 0;
    if (q.reviewCount === 0) score += 1000;
    if (q.lastResult === "wrong") score += 500;
    const last = q.lastReviewedAt ? Date.parse(q.lastReviewedAt) : Date.parse(q.createdAt);
    score += Math.min((now - last) / 3_600_000, 24 * 30); // 每過一小時 +1，上限 30 天
    const accuracy = q.reviewCount ? q.correctCount / q.reviewCount : 0;
    score += (1 - accuracy) * 100;
    score += Math.random() * 50;
    return { q, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].q;
}
