import { redis } from "./redis";
import { dayKey, overdueDays } from "./schedule";
import type { Concept, Project, WrongQuestion } from "./types";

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

/** 作答後存檔，同時把今天記到複習日曆（連同這題上次複習的日子，補上舊紀錄）。 */
export async function saveReviewed(before: WrongQuestion, after: WrongQuestion): Promise<void> {
  const days = [before.lastReviewedAt, after.lastReviewedAt].flatMap((t) => (t ? [dayKey(Date.parse(t))] : []));
  await Promise.all([
    saveQuestion(after),
    // 日曆沒記到不影響作答結果，首頁打開時會再補
    recordReviewDays(days, overdueDays(before)).catch((err) => console.error("複習日曆沒有記到", err)),
  ]);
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

export async function deleteQuestion(q: WrongQuestion): Promise<void> {
  // 題目刪掉後就算不出它拖過哪些天，先記下來，免得日曆上「沒做完」的日子變成做完
  await recordReviewDays([], overdueDays(q)).catch((err) => console.error("複習日曆沒有記到", err));
  await redis().pipeline().del(itemKey(q.id)).zrem(INDEX_KEY, q.id).exec();
}

// ---- 複習日曆 ----
const REVIEW_DAYS_KEY = "wq:review-days"; // set：有複習的日期（台灣時間 YYYY-MM-DD）
const UNFINISHED_KEY = "wq:review-days:unfinished"; // set：有到期題目沒做完的日期
const REVIEW_SINCE_KEY = "wq:review-days:since"; // 開始記錄的日期；更早的日子沒紀錄不代表沒複習

export async function getReviewDays(): Promise<{ days: string[]; unfinished: string[]; since: string | null }> {
  const [days, unfinished, since] = await Promise.all([
    redis().smembers<string[]>(REVIEW_DAYS_KEY),
    redis().smembers<string[]>(UNFINISHED_KEY),
    redis().get<string>(REVIEW_SINCE_KEY),
  ]);
  return { days: days.sort(), unfinished: unfinished.sort(), since };
}

export async function recordReviewDays(days: string[], unfinished: string[] = []): Promise<void> {
  const p = redis().pipeline().set(REVIEW_SINCE_KEY, dayKey(), { nx: true });
  for (const d of new Set(days)) p.sadd(REVIEW_DAYS_KEY, d);
  for (const d of unfinished) p.sadd(UNFINISHED_KEY, d);
  await p.exec();
}

// ---- 專案 ----
const PROJECTS_KEY = "wq:projects"; // hash：id → Project

export async function listProjects(): Promise<Project[]> {
  const m = await redis().hgetall<Record<string, Project>>(PROJECTS_KEY);
  return Object.values(m ?? {}).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function getProject(id: string): Promise<Project | null> {
  return (await redis().hget<Project>(PROJECTS_KEY, id)) ?? null;
}

export async function saveProject(p: Project): Promise<void> {
  await redis().hset(PROJECTS_KEY, { [p.id]: p });
}

/** 刪除專案；裡面的錯題不會刪除，只是變回未分類。 */
export async function deleteProject(id: string): Promise<void> {
  const qs = (await listQuestions()).filter((q) => q.projectId === id);
  const p = redis().pipeline().hdel(PROJECTS_KEY, id);
  for (const q of qs) p.set(itemKey(q.id), { ...q, projectId: null });
  await p.exec();
}

// ---- 觀念寶典 ----
const CONCEPTS_KEY = "wq:concepts"; // hash：id → Concept

/** 所有觀念，最新的在最前面。 */
export async function listConcepts(): Promise<Concept[]> {
  const m = await redis().hgetall<Record<string, Concept>>(CONCEPTS_KEY);
  return Object.values(m ?? {}).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getConcept(id: string): Promise<Concept | null> {
  return (await redis().hget<Concept>(CONCEPTS_KEY, id)) ?? null;
}

export async function saveConcept(c: Concept): Promise<void> {
  await redis().hset(CONCEPTS_KEY, { [c.id]: c });
}

export async function deleteConcept(id: string): Promise<void> {
  await redis().hdel(CONCEPTS_KEY, id);
}

// 純邏輯放在 review-logic.ts，前端也能直接使用
export { pickForReview, withReview } from "./review-logic";
