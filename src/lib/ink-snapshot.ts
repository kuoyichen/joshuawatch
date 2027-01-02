import { toJpeg } from "./crop";
import { strokePath, type Point } from "./ink";

export interface InkSnapshot {
  image: Blob;
  /** 有圖沒載入成功，畫面上少了題目的圖。 */
  figuresMissing: boolean;
}

export interface SnapshotStroke {
  color: string;
  width: number;
  pts: readonly Point[];
  shift: number;
  cuts: readonly { pts: readonly Point[]; size: number }[];
}

const MARGIN = 80; // 筆跡周圍多留一點，才看得出寫在題目的哪裡
const MAX_SIDE = 2000;
const IMAGE_TIMEOUT = 6000;

/**
 * 把筆跡連同底下的題目（灰色）畫成一張圖，給 AI 看解題過程。
 * 畫面上的位置在呼叫當下就量好，之後畫面怎麼變都沒關係。
 */
export async function snapshotInk(host: HTMLElement, strokes: readonly SnapshotStroke[]): Promise<InkSnapshot> {
  const origin = host.getBoundingClientRect();
  const xs = strokes.flatMap((s) => s.pts.map((p) => p[0]));
  const ys = strokes.flatMap((s) => s.pts.map((p) => p[1] + s.shift));
  const range = (v: number[]) => [v.reduce((a, b) => Math.min(a, b)) - MARGIN, v.reduce((a, b) => Math.max(a, b)) + MARGIN];
  const [left, right] = range(xs);
  const [top, bottom] = range(ys);
  const width = right - left;
  const height = bottom - top;
  const scale = Math.min(2, MAX_SIDE / Math.max(width, height));

  const local = (r: DOMRect) => ({ x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height });
  const visible = (b: { x: number; y: number; w: number; h: number }) =>
    b.w > 0 && b.h > 0 && b.x < right && b.x + b.w > left && b.y < bottom && b.y + b.h > top;

  // 題目、選項的文字：一個字一個字照畫面上的位置畫
  const chars: { text: string; font: string; x: number; y: number }[] = [];
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  const charRange = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    const text = node.textContent ?? "";
    if (!parent || !text.trim() || !visible(local(parent.getBoundingClientRect()))) continue;
    const style = getComputedStyle(parent);
    const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    let i = 0;
    for (const ch of text) {
      charRange.setStart(node, i);
      i += ch.length;
      charRange.setEnd(node, i);
      if (!ch.trim()) continue;
      const box = local(charRange.getBoundingClientRect());
      if (visible(box)) chars.push({ text: ch, font, x: box.x, y: box.y + box.h / 2 });
    }
  }
  const boxes = [...host.querySelectorAll("li > button, textarea")].map((el) => local(el.getBoundingClientRect())).filter(visible);
  const pictures = [...host.querySelectorAll("img")]
    // 圖是從照片截出來的：只畫外框裡看得到的部分
    .map((img) => ({ src: img.currentSrc || img.src, box: local(img.getBoundingClientRect()), clip: local(img.parentElement!.getBoundingClientRect()) }))
    .filter((p) => p.src && visible(p.clip));

  const loaded = await Promise.all(pictures.map((p) => loadImage(p.src)));

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const place = (c: CanvasRenderingContext2D) => c.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  place(ctx);
  pictures.forEach(({ box, clip }, i) => {
    const img = loaded[i];
    if (!img) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(clip.x, clip.y, clip.w, clip.h);
    ctx.clip();
    ctx.drawImage(img, box.x, box.y, box.w, box.h);
    ctx.restore();
  });
  ctx.strokeStyle = "#cbd5e1";
  for (const b of boxes) ctx.strokeRect(b.x, b.y, b.w, b.h);
  ctx.fillStyle = "#94a3b8";
  ctx.textBaseline = "middle";
  for (const c of chars) {
    ctx.font = c.font;
    ctx.fillText(c.text, c.x, c.y);
  }

  // 每一筆先畫在另一張透明的紙上，擦掉的地方才不會連題目一起挖掉
  const layer = document.createElement("canvas");
  layer.width = canvas.width;
  layer.height = canvas.height;
  const pen = layer.getContext("2d")!;
  pen.lineCap = pen.lineJoin = "round";
  for (const s of strokes) {
    const target = s.cuts.length ? pen : ctx;
    target.save();
    target.lineCap = target.lineJoin = "round";
    target.translate(0, s.shift);
    if (target === pen) {
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.clearRect(0, 0, layer.width, layer.height);
      place(pen);
      pen.translate(0, s.shift);
    }
    target.strokeStyle = s.color;
    target.lineWidth = s.width;
    target.stroke(new Path2D(strokePath(s.pts)));
    target.globalCompositeOperation = "destination-out";
    for (const c of s.cuts) {
      target.lineWidth = c.size;
      target.stroke(new Path2D(strokePath(c.pts)));
    }
    target.restore();
    if (target === pen) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(layer, 0, 0);
      ctx.restore();
    }
  }
  return { image: toJpeg(canvas), figuresMissing: loaded.some((img) => !img) };
}

/** 重新用可以畫進 canvas 的方式載入圖；失敗回傳 null。 */
function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(null), IMAGE_TIMEOUT);
    const done = (result: HTMLImageElement | null) => {
      clearTimeout(timer);
      resolve(result);
    };
    img.crossOrigin = "anonymous";
    img.onload = () => done(img);
    img.onerror = () => done(null);
    // 畫面上的圖不是用跨網域方式載入的，加參數避免拿到不能用的快取
    const url = new URL(src, location.href);
    url.searchParams.set("canvas", "1");
    img.src = url.href;
  });
}
