import type { WrongQuestion } from "./types";

/**
 * 複習間隔（以記錄當天為第 0 天）：
 * 第 0 天當天訂正 → 第 1 天 → 第 3 天 → 第 7 天，共 4 次。
 * 答對才進入下一階段；答錯則隔天再複習同一階段。
 */
export const STAGE_DAYS = [0, 1, 3, 7] as const;
export const STAGE_LABELS = ["當天訂正", "第 1 天（隔天）", "第 3 天", "第 7 天"] as const;
export const STAGE_TIPS = [
  "寫完立刻看錯因、補觀念，弄懂為什麼錯。",
  "快速回想解題步驟或重做一次，確認不是當下聽懂而已。",
  "遮住詳解重新做一遍，檢驗觀念有沒有穩住。",
  "再做一次原題或同類型題目，把短期記憶轉成長期記憶。",
] as const;
export const TOTAL_STAGES = STAGE_DAYS.length;

const TZ_OFFSET_MS = 8 * 3_600_000; // 台灣時間 UTC+8
const DAY_MS = 86_400_000;

/** 台灣時間某一天 00:00 的時間戳。 */
export function startOfTaipeiDay(t: number): number {
  return Math.floor((t + TZ_OFFSET_MS) / DAY_MS) * DAY_MS - TZ_OFFSET_MS;
}

/** 台灣時間的日期，格式 YYYY-MM-DD。 */
export function dayKey(t = Date.now()): string {
  return new Date(t + TZ_OFFSET_MS).toISOString().slice(0, 10);
}

/** 日期往前或往後幾天。 */
export function addDays(day: string, n: number): string {
  return new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);
}

/** 這題已完成幾個複習階段（舊資料沒有欄位時視為 0）。 */
export function stageOf(q: WrongQuestion): number {
  return q.stage ?? 0;
}

/** 下次該複習的時間；已完成全部階段則為 null。 */
export function nextReviewAt(q: WrongQuestion): number | null {
  if (stageOf(q) >= TOTAL_STAGES) return null;
  if (q.nextReviewAt) return Date.parse(q.nextReviewAt);
  // 舊資料：依記錄日推算
  return startOfTaipeiDay(Date.parse(q.createdAt)) + STAGE_DAYS[stageOf(q)] * DAY_MS;
}

/** 今天（台灣時間）結束前是否該複習。 */
export function isDue(q: WrongQuestion, now = Date.now()): boolean {
  const t = nextReviewAt(q);
  return t !== null && t < startOfTaipeiDay(now) + DAY_MS;
}

/**
 * 這題該複習卻沒複習的日子：從到期那天到昨天（今天還沒過完，不算）。
 * 作答後到期日會往後移，所以要在作答前計算。
 */
export function overdueDays(q: WrongQuestion, now = Date.now()): string[] {
  const due = nextReviewAt(q);
  if (due === null) return [];
  const today = dayKey(now);
  const days: string[] = [];
  for (let d = dayKey(due); d < today; d = addDays(d, 1)) days.push(d);
  return days;
}

/** 看排程判斷今天是不是做了到期的複習：做過的話，下次複習日會是從今天起算的間隔。 */
export function finishedToday(q: WrongQuestion, now = Date.now()): boolean {
  const today = startOfTaipeiDay(now);
  if (!q.lastReviewedAt || Date.parse(q.lastReviewedAt) < today) return false;
  const next = nextReviewAt(q);
  const stage = stageOf(q);
  if (next === null || next === today + DAY_MS) return true;
  return stage > 0 && next === today + (STAGE_DAYS[stage] - STAGE_DAYS[stage - 1]) * DAY_MS;
}

/**
 * 作答後更新排程。只有在「到期」時作答才會推進階段；
 * 還沒到期時作答不影響排程，但已精熟的題目答錯，隔天要從最後一關重新複習。
 */
export function advanceSchedule(q: WrongQuestion, correct: boolean, now = Date.now()): WrongQuestion {
  const today = startOfTaipeiDay(now);
  const stage = stageOf(q);
  if (!isDue(q, now)) {
    if (correct || !q.mastered) return q;
    return {
      ...q,
      stage: Math.min(stage, TOTAL_STAGES - 1),
      nextReviewAt: new Date(today + DAY_MS).toISOString(),
      mastered: false,
    };
  }
  if (!correct) {
    return { ...q, stage, nextReviewAt: new Date(today + DAY_MS).toISOString() };
  }
  const next = stage + 1;
  if (next >= TOTAL_STAGES) {
    return { ...q, stage: next, nextReviewAt: null, mastered: true };
  }
  const gap = STAGE_DAYS[next] - STAGE_DAYS[stage];
  return { ...q, stage: next, nextReviewAt: new Date(today + gap * DAY_MS).toISOString() };
}
