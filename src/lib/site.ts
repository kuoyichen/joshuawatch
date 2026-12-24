/**
 * 同一份前端有兩個版本：
 * - Vercel：網頁和 API 在同一個網址（下面兩個值都是空字串）
 * - GitHub Pages 備用版：只有靜態網頁，資料一樣連到 Vercel 上的 API
 */
const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "";

/** 是否為 GitHub Pages 備用版。 */
export const IS_PAGES = API_BASE !== "";

export function apiUrl(path: string) {
  return `${API_BASE}${path}`;
}

/** 題目詳細頁網址；靜態網站不能有動態路徑，備用版改用查詢參數。 */
export function questionHref(id: string) {
  return IS_PAGES ? `/questions/view?id=${encodeURIComponent(id)}` : `/questions/${id}`;
}
