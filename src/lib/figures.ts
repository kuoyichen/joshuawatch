import type { WrongQuestion } from "./types";

export type Fig = NonNullable<WrongQuestion["figures"]>[number];

// 題目或選項文字裡的圖標記，例如［圖：圖 10 二氧化碳相圖…］、[圖 10]、［圖 A］
export const FIGURE_MARK_RE = /[［\[]\s*圖\s*[：:]?([^］\]]*)[］\]]/g;

export function hasFigureMark(text: string): boolean {
  return new RegExp(FIGURE_MARK_RE.source).test(text);
}

/** 拿掉文字裡的圖標記（圖已經直接顯示在旁邊時用）。 */
export function stripFigureMarks(text: string): string {
  return text.replace(FIGURE_MARK_RE, "").replace(/\s{2,}/g, " ").trim();
}

/** 圖的編號，例如「圖 10」→ 10、「圖 A」→ A（全形轉半形、英文轉大寫）。 */
function figId(text: string): string | null {
  const m = text.match(/圖\s*([0-9０-９]+|[A-Za-zＡ-Ｚａ-ｚ]+)/) ?? text.trim().match(/^([0-9０-９]+|[A-Za-zＡ-Ｚａ-ｚ])\b/);
  if (!m) return null;
  return m[1].replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).toUpperCase();
}

/** 舊資料沒有記錄圖屬於哪個選項時，用選項裡的［圖 A］標記和圖的名稱「圖 A」對起來。 */
function guessOption(options: string[], label: string): number {
  const id = figId(label);
  if (!id) return -1;
  return options.findIndex((o) =>
    [...o.matchAll(new RegExp(FIGURE_MARK_RE.source, "g"))].some((m) => figId(`圖${m[1]}`) === id),
  );
}

/** 把圖分成題目本身的圖、以及各選項自己的圖。 */
export function splitFigures(options: string[], figures: Fig[]): { main: Fig[]; byOption: Fig[][] } {
  const byOption: Fig[][] = options.map(() => []);
  const main: Fig[] = [];
  const recorded = figures.some((f) => f.option !== undefined);
  for (const f of figures) {
    const idx = recorded ? (f.option ?? -1) : guessOption(options, f.label);
    if (idx >= 0 && idx < options.length) byOption[idx].push(f);
    else main.push(f);
  }
  return { main, byOption };
}

/**
 * 是否需要請伺服器（重新）找圖：
 * - 舊錯題從來沒找過圖、但文字裡有圖標記
 * - 舊版找圖沒有分出哪張圖屬於哪個選項，而選項裡有圖（重找一次，順便讓截圖不含選項標號）
 */
export function needsFigureDetect(q: Pick<WrongQuestion, "figures" | "questionText" | "options">): boolean {
  const optionMarks = q.options.some(hasFigureMark);
  if (q.figures === undefined) return hasFigureMark(q.questionText) || optionMarks;
  return optionMarks && q.figures.length > 0 && q.figures.every((f) => f.option === undefined);
}
