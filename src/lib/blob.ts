import { del, get, put, type BlobAccessType, type PutBlobResult } from "@vercel/blob";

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

/** 讀取錯題圖片內容（給 Claude 解題用）。 */
export async function readImage(q: {
  imageUrl: string;
  imageAccess?: BlobAccessType;
}): Promise<{ base64: string; mediaType: "image/jpeg" | "image/png" | "image/webp" } | undefined> {
  try {
    const result = await get(q.imageUrl, { access: q.imageAccess ?? BLOB_ACCESS });
    if (!result) return undefined;
    const buf = Buffer.from(await new Response(result.stream).arrayBuffer());
    const type = result.blob.contentType ?? "image/jpeg";
    const mediaType = (["image/png", "image/webp"].includes(type) ? type : "image/jpeg") as
      | "image/jpeg"
      | "image/png"
      | "image/webp";
    return { base64: buf.toString("base64"), mediaType };
  } catch (err) {
    console.error("讀取圖片失敗", err);
    return undefined;
  }
}

/** 刪除照片；失敗只留紀錄，不影響已經存好的資料。 */
export async function deleteImage(url: string): Promise<void> {
  try {
    await del(url);
  } catch (err) {
    console.error("刪除圖片失敗", err);
  }
}
