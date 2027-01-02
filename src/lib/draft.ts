import type { WrongQuestion } from "./types";
import type { Point } from "./ink";
import { shouldUseVariant } from "./variant";

/**
 * 還沒交出答案的題目：手寫筆跡和填到一半的答案，每一題各留一份。
 * 存在這台裝置，跳過後回到上一題、切到別的畫面或 App 再回來時可以接著做；交出答案就清掉。
 */
export interface Draft {
  key: string;
  at: number;
  strokes: SavedStroke[];
  selected: number[];
  text: string;
  /** 按了跳過：筆跡留著，但下次打開複習頁不會先出這一題。 */
  skipped?: boolean;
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

const KEY = "wq:drafts";
const OLD_KEY = "wq:draft"; // 以前只存最近一題
const MAX_DRAFTS = 30;
const MAX_AGE = 30 * 86_400_000; // 一直沒做的題目，一個月後清掉
const RESUME_AGE = 86_400_000; // 隔天就不用先出沒做完的那一題了
let drafts: Draft[] | undefined; // 最近動過的在最後；undefined 表示還沒從 localStorage 讀過

/** 同一題的原題和類似題分開算；createdAt 是類似題的時間，原題留空。 */
export const draftKey = (id: string, createdAt = "") => `${id}:${createdAt}`;

function read(): Draft[] {
  if (!drafts) {
    if (typeof window === "undefined") return [];
    try {
      const old = JSON.parse(localStorage.getItem(OLD_KEY) ?? "null") as Draft | null;
      drafts = (JSON.parse(localStorage.getItem(KEY) ?? "null") as Draft[] | null) ?? (old ? [old] : []);
    } catch {
      drafts = [];
    }
  }
  return drafts.filter((d) => Date.now() - d.at < MAX_AGE);
}

function write(next: Draft[]) {
  drafts = next.slice(-MAX_DRAFTS);
  // 空間不足時先放掉最舊的；都存不下就只留在記憶體，換頁再回來仍然在
  for (let from = 0; from <= drafts.length; from++) {
    try {
      localStorage.setItem(KEY, JSON.stringify(drafts.slice(from)));
      localStorage.removeItem(OLD_KEY);
      return;
    } catch {
      // 再少存一題試試
    }
  }
}

export function loadDraft(key: string | null): Draft | null {
  return read().find((d) => d.key === key) ?? null;
}

export function saveDraft(key: string, patch: Partial<Pick<Draft, "strokes" | "selected" | "text">>) {
  const next = { ...(loadDraft(key) ?? { strokes: [], selected: [], text: "" }), ...patch, key, at: Date.now(), skipped: false };
  if (next.strokes.length || next.selected.length || next.text) write([...read().filter((d) => d.key !== key), next]);
  else clearDraft(key);
}

export function clearDraft(key: string) {
  if (loadDraft(key)) write(read().filter((d) => d.key !== key));
}

export function skipDraft(key: string) {
  if (loadDraft(key)) write(read().map((d) => (d.key === key ? { ...d, skipped: true } : d)));
}

/** 上次做到一半、沒有跳過的題目（最近的那一題）；已經不在清單裡就沒有。 */
export function draftQuestion(all: WrongQuestion[]): WrongQuestion | undefined {
  const d = read().findLast((x) => !x.skipped && Date.now() - x.at < RESUME_AGE);
  return d ? all.find((q) => draftKey(q.id, shouldUseVariant(q) ? q.variant?.createdAt : undefined) === d.key) : undefined;
}
