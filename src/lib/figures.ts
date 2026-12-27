import type { WrongQuestion } from "./types";

export type Fig = NonNullable<WrongQuestion["figures"]>[number];
export type Box = Fig["box"];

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

/** 把圖分成題目本身的圖、以及各選項自己的圖（包含使用者刪掉的）。 */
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

export const isVisible = (f: { hidden?: boolean }) => !f.hidden;

/** 圖被使用者刪掉後，文字裡對應的［圖 3］標記也不再顯示；全部刪掉時所有標記都拿掉。 */
export function dropHiddenMarks(text: string, figures: { label: string; hidden?: boolean }[]): string {
  if (!figures.some((f) => f.hidden)) return text;
  const visible = figures.filter(isVisible);
  const visibleIds = visible.map((f) => figId(f.label));
  const hiddenIds = figures.filter((f) => f.hidden).map((f) => figId(f.label));
  return text
    .replace(FIGURE_MARK_RE, (mark, inner: string) => {
      if (visible.length === 0) return "";
      const id = figId(`圖${inner}`);
      return id && hiddenIds.includes(id) && !visibleIds.includes(id) ? "" : mark;
    })
    .trimEnd();
}

/** 把 indexes 列出的圖標成刪除，其他的恢復顯示。 */
export function withHidden<T extends { hidden?: boolean }>(figures: T[], indexes: unknown[]): T[] {
  return figures.map((f, i) => {
    const next = { ...f };
    if (indexes.includes(i)) next.hidden = true;
    else delete next.hidden;
    return next;
  });
}

/** 套用使用者重新框選的範圍（索引 → 新範圍，0～1 比例）；不合理的範圍略過。 */
export function withBoxes<T extends { box: Box }>(figures: T[], boxes: Record<string, Partial<Box> | undefined>): T[] {
  return figures.map((f, i) => {
    const b = boxes[i];
    if (!b || ![b.x, b.y, b.w, b.h].every(Number.isFinite)) return f;
    const clamp = (v: number) => Math.min(Math.max(v, 0), 1);
    const x = clamp(b.x!);
    const y = clamp(b.y!);
    const w = clamp(b.x! + b.w!) - x;
    const h = clamp(b.y! + b.h!) - y;
    return w > 0 && h > 0 ? { ...f, box: { x, y, w, h } } : f;
  });
}

/** 舊錯題從來沒找過圖、但文字裡有圖標記時，請伺服器補找一次。已經有的截圖不重找，免得原本對的圖被換掉。 */
export function needsFigureDetect(q: Pick<WrongQuestion, "figures" | "questionText" | "options">): boolean {
  return q.figures === undefined && (hasFigureMark(q.questionText) || q.options.some(hasFigureMark));
}
