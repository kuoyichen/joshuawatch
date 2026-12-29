export type QuestionType =
  | "選擇題"
  | "填充題"
  | "計算題"
  | "是非題"
  | "簡答題"
  | "申論題"
  | "配合題"
  | "其他";

export interface WrongQuestion {
  id: string;
  createdAt: string; // ISO 時間
  imagePathname: string; // Vercel Blob pathname
  imageUrl: string; // Vercel Blob URL
  imageAccess?: "public" | "private";
  subject: string; // 科目，例如 數學
  topic: string; // 單元／主題，例如 一元二次方程式
  questionType: QuestionType | string;
  questionText: string; // 完整辨識出的題目
  options: string[]; // 選擇題選項（若有）
  keyConcepts: string[]; // 相關觀念
  // 題目中的圖在照片裡的位置（0～1 比例），顯示時從照片截出來；undefined 表示還沒偵測過（舊資料）
  figures?: {
    label: string;
    box: { x: number; y: number; w: number; h: number };
    option?: number; // 這張圖屬於第幾個選項（從 0 開始）；-1 表示題目本身的圖；舊資料沒有這欄
    hidden?: boolean; // 使用者在修改頁刪掉的圖；位置留著，之後可以復原
  }[];
  // 正確答案（舊資料可能沒有，第一次作答時再自動解題）
  multipleAnswers?: boolean; // 是否為多選題
  correctOptions?: number[]; // 選擇題正確選項的索引（從 0 開始）
  answerText?: string; // 非選擇題的標準答案
  explanation?: string; // 解析
  // 詳解是從使用者拍的解答照片辨識來的；沒有這欄表示詳解由 AI 生成。附圖位置是在這張照片裡的比例（0～1）
  explanationPhoto?: {
    imageUrl: string;
    imageAccess?: "public" | "private";
    figures: { label: string; box: { x: number; y: number; w: number; h: number }; hidden?: boolean }[];
  };
  explanationStale?: boolean; // 答案改過、但解析還是依舊答案寫的
  variant?: Variant; // 第 7 天複習改出的類似題
  pastVariant?: Variant; // 上一題做過的類似題（當天的成果報告還要顯示）
  note: string; // 使用者備註
  projectId?: string | null; // 使用者自訂的專案（例如「第二次段考」）；沒有則為未分類
  // 複習紀錄
  reviewCount: number;
  correctCount: number;
  lastReviewedAt: string | null;
  lastResult: "correct" | "wrong" | null;
  streak?: number; // 連續答對次數
  stage?: number; // 已完成的複習階段數（0～4，對應第 0、1、3、7 天）
  nextReviewAt?: string | null; // 下次該複習的時間；null 表示已完成全部階段
  mastered: boolean;
}

/** AI 依錯題出的類似題：觀念相同，數字或情境不同。 */
export interface VariantContent {
  questionText: string;
  options: string[];
  multipleAnswers: boolean;
  correctOptions: number[];
  answerText: string;
  explanation: string;
  usesFigure: boolean; // 沿用原題的圖
}

/**
 * ready：驗算通過，可以拿來複習；used：已經做過，再複習時要換新的；reported：使用者回報有問題，不再出；
 * failed：出不了合適的題目或驗算沒過，維持複習原題。
 */
export type Variant =
  | ({ status: "ready" | "used" | "reported"; createdAt: string } & VariantContent)
  | { status: "failed"; createdAt: string };

/** 從講義拍下來的觀念重點（觀念寶典）。 */
export interface Concept {
  id: string;
  createdAt: string; // ISO 時間
  imageUrl: string; // Vercel Blob URL
  imageAccess?: "public" | "private";
  subject: string; // 科目，例如 數學
  topic: string; // 章節／單元，例如 平面向量
  title: string; // 觀念名稱，例如 二階行列式及其性質
  content: string; // 觀念內容（數學式為 $ 包起來的 LaTeX，表格為 Markdown 表格）
  figures: { label: string; box: { x: number; y: number; w: number; h: number } }[]; // 附圖在照片裡的位置（0～1 比例）
  note: string; // 使用者備註
}

/** 使用者自訂的專案，用來把錯題分組（例如依考試或科目）。 */
export interface Project {
  id: string;
  name: string;
  createdAt: string;
}
