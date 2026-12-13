import { put, type BlobAccessType, type PutBlobResult } from "@vercel/blob";

// Blob store 的存取類型需與建立 store 時的設定相同。預設為 private（錯題照片不公開）。
export const BLOB_ACCESS: BlobAccessType =
  process.env.BLOB_ACCESS === "public" ? "public" : "private";

/**
 * 上傳圖片；若 store 的存取類型和設定不同（例如 store 是 public），
 * 會自動改用另一種類型重試，並回傳實際使用的類型。
 */
export async function putImage(
  pathname: string,
  body: Buffer,
  contentType: string,
): Promise<PutBlobResult & { access: BlobAccessType }> {
  const opts = (access: BlobAccessType) => ({ access, contentType, addRandomSuffix: true });
  try {
    return { ...(await put(pathname, body, opts(BLOB_ACCESS))), access: BLOB_ACCESS };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (!/access on a (public|private) store/i.test(msg)) throw err;
    const other: BlobAccessType = BLOB_ACCESS === "private" ? "public" : "private";
    return { ...(await put(pathname, body, opts(other))), access: other };
  }
}
