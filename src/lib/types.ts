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
  // 正確答案（舊資料可能沒有，第一次作答時再自動解題）
  multipleAnswers?: boolean; // 是否為多選題
  correctOptions?: number[]; // 選擇題正確選項的索引（從 0 開始）
  answerText?: string; // 非選擇題的標準答案
  explanation?: string; // 解析
  note: string; // 使用者備註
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
