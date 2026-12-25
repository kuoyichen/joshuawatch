import type { ImageMediaType } from "./recognize";

const EXT: Record<ImageMediaType, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** 檢查並讀取上傳的照片；不能用時回傳錯誤訊息與狀態碼。 */
export async function readUpload(image: FormDataEntryValue | null) {
  if (!(image instanceof File) || image.size === 0) return { error: "請提供圖片", status: 400 };
  const mediaType = (image.type || "image/jpeg") as ImageMediaType;
  if (!(mediaType in EXT)) return { error: "只支援 JPEG、PNG、WebP 圖片", status: 400 };
  if (image.size > 4 * 1024 * 1024) return { error: "圖片太大（上限 4MB）", status: 413 };
  const bytes = Buffer.from(await image.arrayBuffer());
  return { bytes, base64: bytes.toString("base64"), mediaType, ext: EXT[mediaType] };
}
