import type { PercentCrop } from "react-image-crop";

const MAX_SIDE = 2000; // 上傳前縮小，避免超過大小限制

/** 把照片上框選的範圍截成 JPEG。 */
export async function cropToBlob(img: HTMLImageElement, crop: PercentCrop): Promise<Blob> {
  // crop 是百分比，直接換算成原始像素，不受畫面縮放影響
  const sx = (crop.x / 100) * img.naturalWidth;
  const sy = (crop.y / 100) * img.naturalHeight;
  const sw = (crop.width / 100) * img.naturalWidth;
  const sh = (crop.height / 100) * img.naturalHeight;
  const ratio = Math.min(1, MAX_SIDE / Math.max(sw, sh));

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sw * ratio);
  canvas.height = Math.round(sh * ratio);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("裁切失敗"))), "image/jpeg", 0.9),
  );
}
