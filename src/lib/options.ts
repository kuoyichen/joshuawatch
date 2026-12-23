// 選項開頭原本的標號：(A)、（B）、(1)、A.、① 等
const LABEL_RE = /^\s*(?:[(（]\s*(?:[A-HＡ-Ｈa-h]|[1-9１-９])\s*[)）]|[A-HＡ-Ｈ]\s*[.．、:：]|[①-⑨])\s*/;

/**
 * 選項文字（含標號）。一律沿用考卷上的順序和標號，複習、詳細頁和詳解才會對得上；
 * 考卷上沒有標號時，依順序補 (A)(B)(C)…。
 */
export function labeledOption(text: string, index: number): string {
  return LABEL_RE.test(text) ? text : `(${String.fromCharCode(65 + index)}) ${text}`;
}
