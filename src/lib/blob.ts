import type { BlobAccessType } from "@vercel/blob";

// Blob store 的存取類型需與建立 store 時的設定相同。預設為 private（錯題照片不公開）。
export const BLOB_ACCESS: BlobAccessType =
  process.env.BLOB_ACCESS === "public" ? "public" : "private";
