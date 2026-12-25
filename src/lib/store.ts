import { redis } from "./redis";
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
