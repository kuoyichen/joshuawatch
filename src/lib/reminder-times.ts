import { redis } from "./redis";

const TIMES_KEY = "push:times"; // 要提醒的台灣時間整點，例如 [7, 17, 19, 21]

/** 可以選的提醒時段（台灣時間整點）。vercel.json 每個整點各有一個每天一次的排程。 */
export const AVAILABLE_HOURS = Array.from({ length: 16 }, (_, i) => i + 7); // 7 ~ 22 點
export const DEFAULT_HOURS = [7, 17, 19, 21];

export function normalizeHours(input: unknown): number[] {
  if (!Array.isArray(input)) return [];
  const set = new Set(input.map(Number).filter((h) => AVAILABLE_HOURS.includes(h)));
  return [...set].sort((a, b) => a - b);
}

export async function getReminderHours(): Promise<number[]> {
  const saved = await redis().get<number[]>(TIMES_KEY);
  return saved ? normalizeHours(saved) : DEFAULT_HOURS;
}

export async function setReminderHours(hours: number[]) {
  await redis().set(TIMES_KEY, normalizeHours(hours));
}

/** 現在是台灣時間幾點。 */
export function taipeiHour(now = Date.now()): number {
  return new Date(now + 8 * 3_600_000).getUTCHours();
}
