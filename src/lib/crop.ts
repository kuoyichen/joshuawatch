import type { PercentCrop } from "react-image-crop";

const MAX_SIDE = 2000; // 上傳前縮小，避免超過大小限制

const MAX_JOINED_HEIGHT = 3000; // 幾段接成一張時的高度上限
const JOIN_GAP = 40; // 段與段之間留白，才看得出是分開的

/** 把照片上框選的範圍畫到 canvas。 */
export function cropToCanvas(img: HTMLImageElement, crop: PercentCrop): HTMLCanvasElement {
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
  return canvas;
}

/** 把照片上框選的範圍截成 JPEG。 */
export function cropToBlob(img: HTMLImageElement, crop: PercentCrop): Promise<Blob> {
  return toJpeg(cropToCanvas(img, crop));
}

/** 把框選的幾段依順序由上到下接成一張 JPEG。 */
export function joinToBlob(parts: HTMLCanvasElement[]): Promise<Blob> {
  if (parts.length === 1) return toJpeg(parts[0]);
  const width = Math.max(...parts.map((p) => p.width));
  const height = parts.reduce((sum, p) => sum + p.height, JOIN_GAP * (parts.length - 1));
  const ratio = Math.min(1, MAX_JOINED_HEIGHT / height);

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  let y = 0;
  for (const p of parts) {
    ctx.drawImage(p, 0, y * ratio, p.width * ratio, p.height * ratio);
    y += p.height + JOIN_GAP;
  }
  return toJpeg(canvas);
}

function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("裁切失敗"))), "image/jpeg", 0.9),
  );
}
