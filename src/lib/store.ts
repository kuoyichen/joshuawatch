import { redis } from "./redis";
import { dayKey, finishedToday, isDue, overdueDays } from "./schedule";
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

/** 作答後存檔，同時記下作答時間，並把今天記到複習日曆（連同這題上次複習的時間，補上舊紀錄）。 */
export async function saveReviewed(before: WrongQuestion, after: WrongQuestion): Promise<void> {
  const days = [before.lastReviewedAt, after.lastReviewedAt].flatMap((t) => (t ? [dayKey(Date.parse(t))] : []));
  await Promise.all([
    saveQuestion(after),
    // 日曆沒記到不影響作答結果，首頁打開時會再補
    recordReviewDays(days, { left: overdueDays(before), done: isDue(before) }).catch((err) => console.error("複習日曆沒有記到", err)),
    addAnswers([...lastAnswer(before), ...lastAnswer(after)]).catch((err) => console.error("作答時間沒有記到", err)),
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
  await recordReviewDays([], { left: overdueDays(q) }).catch((err) => console.error("複習日曆沒有記到", err));
  await redis().pipeline().del(itemKey(q.id)).zrem(INDEX_KEY, q.id).exec();
}

// ---- 複習日曆 ----
const REVIEW_DAYS_KEY = "wq:review-days"; // set：有複習的日期（台灣時間 YYYY-MM-DD）
const UNFINISHED_KEY = "wq:review-days:unfinished"; // set：有到期題目沒做完的日期
const REVIEW_SINCE_KEY = "wq:review-days:since"; // 開始記錄的日期；更早的日子沒紀錄不代表沒複習

const DONE_KEY = "wq:review-days:done"; // hash：日期 → 當天做完幾題到期的題目
const LEFT_KEY = "wq:review-days:left"; // hash：日期 → 當天沒做、後來才補做（或刪掉）的題數；現在還沒做的由前端推算
const COUNTS_SINCE_KEY = "wq:review-days:counts-since"; // 開始記錄題數的日期；更早只知道有沒有做完

/** 第一次使用時，先把今天已經做完的題數算進去。回傳開始記錄題數的日期。 */
async function ensureCounts(): Promise<string> {
  const since = await redis().get<string>(COUNTS_SINCE_KEY);
  if (since) return since;
  const finished = (await listQuestions()).filter((q) => finishedToday(q)).length;
  const today = dayKey();
  const first = await redis().set(COUNTS_SINCE_KEY, today, { nx: true });
  if (first && finished) await redis().hincrby(DONE_KEY, today, finished);
  return today;
}

export interface ReviewDays {
  days: string[];
  unfinished: string[];
  since: string | null;
  done: Record<string, number>;
  left: Record<string, number>;
  countsSince: string;
}

export async function getReviewDays(): Promise<ReviewDays> {
  const countsSince = await ensureCounts();
  const [days, unfinished, since, done, left] = await Promise.all([
    redis().smembers<string[]>(REVIEW_DAYS_KEY),
    redis().smembers<string[]>(UNFINISHED_KEY),
    redis().get<string>(REVIEW_SINCE_KEY),
    redis().hgetall<Record<string, number>>(DONE_KEY),
    redis().hgetall<Record<string, number>>(LEFT_KEY),
  ]);
  return { days: days.sort(), unfinished: unfinished.sort(), since, done: done ?? {}, left: left ?? {}, countsSince };
}

export async function recordReviewDays(
  days: string[],
  { left = [], done = false }: { left?: string[]; done?: boolean } = {}, // left：這題拖過的日子；done：今天做完一題到期的題目
): Promise<void> {
  if (done || left.length > 0) await ensureCounts();
  const p = redis().pipeline().set(REVIEW_SINCE_KEY, dayKey(), { nx: true });
  for (const d of new Set(days)) p.sadd(REVIEW_DAYS_KEY, d);
  for (const d of left) p.sadd(UNFINISHED_KEY, d).hincrby(LEFT_KEY, d, 1);
  if (done) p.hincrby(DONE_KEY, dayKey(), 1);
  await p.exec();
}

// ---- 練習時段 ----
const ANSWERS_KEY = "wq:answers"; // sorted set：每次作答一筆 "時間戳:題目 id"，score = 時間戳
const ANSWERS_SINCE_KEY = "wq:answers:since"; // 開始完整記錄的時間；更早的只補得到部分紀錄

interface AnswerTime {
  id: string;
  t: number;
}

function lastAnswer(q: WrongQuestion): AnswerTime[] {
  return q.lastReviewedAt ? [{ id: q.id, t: Date.parse(q.lastReviewedAt) }] : [];
}

/** 同一筆重複加入不會多算。 */
async function addAnswers(answers: AnswerTime[]): Promise<void> {
  if (answers.length === 0) return;
  const [first, ...rest] = answers.map(({ id, t }) => ({ score: t, member: `${t}:${id}` }));
  await redis().zadd(ANSWERS_KEY, first, ...rest);
}

/** 第一次讀取時，用每題最後一次作答的時間補上舊紀錄。回傳開始完整記錄的時間。 */
async function ensureAnswerLog(): Promise<number> {
  const since = await redis().get<number>(ANSWERS_SINCE_KEY);
  if (since) return since;
  const now = Date.now();
  await addAnswers((await listQuestions()).flatMap(lastAnswer));
  await redis().set(ANSWERS_SINCE_KEY, now, { nx: true });
  return now;
}

async function readAnswers(): Promise<AnswerTime[]> {
  const members = await redis().zrange<string[]>(ANSWERS_KEY, 0, -1);
  return members.map((m) => {
    const i = m.indexOf(":");
    return { t: Number(m.slice(0, i)), id: m.slice(i + 1) };
  });
}

/** 每次作答的時間，由早到晚。 */
export async function getAnswerTimes(): Promise<number[]> {
  await ensureAnswerLog();
  return (await readAnswers()).map((a) => a.t);
}

/** 補上手機留著的舊作答紀錄；手機和伺服器的時間會差一點，同一題五分鐘內視為同一次。 */
export async function addOldAnswers(answers: AnswerTime[]): Promise<void> {
  const since = await ensureAnswerLog();
  const known = await readAnswers();
  await addAnswers(
    answers.filter((a) => a.t < since && !known.some((k) => k.id === a.id && Math.abs(k.t - a.t) < 5 * 60_000)),
  );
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
