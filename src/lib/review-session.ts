"use client";

import { useSyncExternalStore } from "react";
import { dayKey } from "./schedule";
import type { WrongQuestion } from "./types";

/**
 * 今天「每日複習」的作答紀錄，存在手機的 localStorage（以台灣時間的日期分開），
 * 複習結束後用來產生成果報告。同一題只留最後一次的結果。
 */
export interface SessionEntry {
  id: string;
  correct: boolean;
  answer: string; // 學生的作答（選擇題為選到的選項文字）
  at: string;
  variant?: string; // 做的是類似題時，記下是哪一題（類似題的 createdAt）
}

export interface AiReport {
  overview: string;
  toFix: { id: string; misconception: string; keyPoint: string; tip: string }[];
  toReinforce: { concept: string; point: string; extension: string }[];
}

const PREFIX = "wq:review-session:";
const REPORT_PREFIX = "wq:review-report:";

export const todayKey = dayKey;

/** 這台裝置上還留著作答紀錄的日期（最近幾天）。 */
export function sessionDays(): string[] {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIX))
      .map((k) => k.slice(PREFIX.length));
  } catch {
    return [];
  }
}

/** 這台裝置上還留著的作答時間（最近幾天，每題每天只有最後一次）。 */
export function savedAnswerTimes(): { id: string; at: string }[] {
  return sessionDays().flatMap((day) => read(day).map(({ id, at }) => ({ id, at })));
}

const listeners = new Set<() => void>();
const cache = new Map<string, SessionEntry[]>();
const EMPTY: SessionEntry[] = [];

function read(day: string): SessionEntry[] {
  if (typeof window === "undefined") return EMPTY;
  const hit = cache.get(day);
  if (hit) return hit;
  let entries: SessionEntry[] = EMPTY;
  try {
    const raw = localStorage.getItem(PREFIX + day);
    if (raw) entries = JSON.parse(raw);
  } catch {
    entries = EMPTY;
  }
  cache.set(day, entries);
  return entries;
}

/** 記錄一題的作答結果到今天的複習紀錄。 */
export function recordSessionAnswer(entry: Omit<SessionEntry, "at">) {
  const day = todayKey();
  const next = [...read(day).filter((e) => e.id !== entry.id), { ...entry, at: new Date().toISOString() }];
  cache.set(day, next);
  try {
    localStorage.setItem(PREFIX + day, JSON.stringify(next));
    // 只保留最近 7 天的紀錄
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && (k.startsWith(PREFIX) || k.startsWith(REPORT_PREFIX))) {
        const d = k.slice(k.startsWith(PREFIX) ? PREFIX.length : REPORT_PREFIX.length);
        if (d < todayKey(Date.now() - 7 * 86_400_000)) localStorage.removeItem(k);
      }
    }
  } catch {
    // 空間不足就只留在記憶體
  }
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** 今天的複習紀錄（伺服器端渲染時為空）。 */
export function useTodaySession(): SessionEntry[] {
  return useSyncExternalStore(
    subscribe,
    () => read(todayKey()),
    () => EMPTY,
  );
}

/**
 * 今天的作答紀錄；手機上沒有紀錄時（例如這個功能上線前就複習完、或換了一台裝置），
 * 改用伺服器上每題「最後一次作答」是今天的結果補上（沒有記到當時填的答案）。
 */
export function useTodayEntries(questions: WrongQuestion[] | null): SessionEntry[] {
  const session = useTodaySession();
  if (session.length > 0 || !questions) return session;
  const today = todayKey();
  return questions
    .filter((q) => q.lastReviewedAt && q.lastResult && todayKey(Date.parse(q.lastReviewedAt)) === today)
    .map((q) => ({ id: q.id, correct: q.lastResult === "correct", answer: "", at: q.lastReviewedAt! }));
}

/** 報告內容依作答結果而定；作答有變（例如多複習了幾題）就要重新產生。 */
export function sessionSignature(entries: SessionEntry[]): string {
  return entries
    .map((e) => `${e.id}:${e.correct ? 1 : 0}`)
    .sort()
    .join(",");
}

export function loadCachedReport(signature: string): AiReport | null {
  try {
    const raw = localStorage.getItem(REPORT_PREFIX + todayKey());
    if (!raw) return null;
    const saved = JSON.parse(raw) as { signature: string; report: AiReport };
    return saved.signature === signature ? saved.report : null;
  } catch {
    return null;
  }
}

export function saveCachedReport(signature: string, report: AiReport) {
  try {
    localStorage.setItem(REPORT_PREFIX + todayKey(), JSON.stringify({ signature, report }));
  } catch {
    // 忽略
  }
}
