import type { WrongQuestion } from "./types";
import type { Point } from "./ink";
import { shouldUseVariant } from "./variant";

/**
 * 還沒做完的那一題：手寫筆跡和填到一半的答案。
 * 存在這台裝置，不小心切到別的畫面或 App 再回來時可以接著做；交卷或跳過就清掉。只留最近一題。
 */
export interface Draft {
  key: string;
  at: number;
  strokes: SavedStroke[];
  selected: number[];
  text: string;
}

export interface SavedStroke {
  color: string;
  width: number;
  pts: readonly Point[];
  cuts: readonly { pts: readonly Point[]; size: number }[];
  /** 下筆處是題目區塊的第幾段；-1 表示不屬於任何一段。 */
  block: number;
  blockTop: number;
}

const KEY = "wq:draft";
const MAX_AGE = 24 * 3_600_000; // 隔天就不用接著做了
let draft: Draft | null | undefined; // undefined 表示還沒從 localStorage 讀過

/** 同一題的原題和類似題分開算；createdAt 是類似題的時間，原題留空。 */
export const draftKey = (id: string, createdAt = "") => `${id}:${createdAt}`;

function read(): Draft | null {
  if (draft === undefined) {
    if (typeof window === "undefined") return null;
    try {
      draft = JSON.parse(localStorage.getItem(KEY) ?? "null") as Draft | null;
    } catch {
      draft = null;
    }
  }
  return draft && Date.now() - draft.at < MAX_AGE ? draft : null;
}

function write(next: Draft | null) {
  draft = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // 空間不足就只留在記憶體，換頁再回來仍然在
  }
}

export function loadDraft(key: string | null): Draft | null {
  const d = read();
  return d && d.key === key ? d : null;
}

export function saveDraft(key: string, patch: Partial<Pick<Draft, "strokes" | "selected" | "text">>) {
  const next = { ...(loadDraft(key) ?? { strokes: [], selected: [], text: "" }), ...patch, key, at: Date.now() };
  if (next.strokes.length || next.selected.length || next.text) write(next);
  else clearDraft(key);
}

export function clearDraft(key: string) {
  if (read()?.key === key) write(null);
}

/** 上次做到一半的題目；已經不在清單裡就沒有。 */
export function draftQuestion(all: WrongQuestion[]): WrongQuestion | undefined {
  const d = read();
  return d ? all.find((q) => draftKey(q.id, shouldUseVariant(q) ? q.variant?.createdAt : undefined) === d.key) : undefined;
}
