"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import ReactCrop, { type Crop, type PixelCrop } from "react-image-crop";
import type { WrongQuestion } from "@/lib/types";
import { QuestionBody, Tags } from "@/components/QuestionView";

const MAX_SIDE = 2000; // 上傳前縮小，避免超過大小限制

async function cropToBlob(img: HTMLImageElement, crop: PixelCrop): Promise<Blob> {
  // crop 是以畫面上顯示的尺寸計算，要換算回原始像素
  const scaleX = img.naturalWidth / img.width;
  const scaleY = img.naturalHeight / img.height;
  const sx = crop.x * scaleX;
  const sy = crop.y * scaleY;
  const sw = crop.width * scaleX;
  const sh = crop.height * scaleY;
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

export default function AddPage() {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const [src, setSrc] = useState<string | null>(null);
  const [crop, setCrop] = useState<Crop>();
  const [pixelCrop, setPixelCrop] = useState<PixelCrop>();
  const [subject, setSubject] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<WrongQuestion[]>([]);

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (src) URL.revokeObjectURL(src);
    setSrc(URL.createObjectURL(file));
    setCrop(undefined);
    setPixelCrop(undefined);
    setError("");
  }

  function onImageLoad() {
    // 預設框選中間 80% 的區域
    const c: Crop = { unit: "%", x: 10, y: 10, width: 80, height: 80 };
    setCrop(c);
    const img = imgRef.current!;
    setPixelCrop({
      unit: "px",
      x: img.width * 0.1,
      y: img.height * 0.1,
      width: img.width * 0.8,
      height: img.height * 0.8,
    });
  }

  async function submit() {
    if (!imgRef.current || !pixelCrop?.width || !pixelCrop?.height) {
      setError("請先框選錯題的範圍");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const blob = await cropToBlob(imgRef.current, pixelCrop);
      const fd = new FormData();
      fd.append("image", blob, "question.jpg");
      if (subject.trim()) fd.append("subject", subject.trim());
      if (note.trim()) fd.append("note", note.trim());
      const res = await fetch("/api/questions", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `上傳失敗（${res.status}）`);
      setSaved((s) => [data.question, ...s]);
      setNote("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "上傳失敗");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">拍照新增錯題</h1>

      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
      <input ref={galleryRef} type="file" accept="image/*" hidden onChange={onFile} />

      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={() => cameraRef.current?.click()}
          className="py-4 rounded-2xl bg-blue-600 text-white text-lg font-semibold"
        >
          📷 {src ? "重新拍照" : "拍照"}
        </button>
        <button
          onClick={() => galleryRef.current?.click()}
          className="py-4 rounded-2xl bg-white border border-slate-300 text-lg"
        >
          🖼️ 從相簿選
        </button>
      </div>

      {src && (
        <>
          <p className="text-sm text-slate-600">拖曳框線，框選出<b>一題</b>錯題（包含題目與選項）。</p>
          <div className="rounded-xl overflow-hidden border border-slate-300 bg-slate-200 touch-none">
            <ReactCrop
              crop={crop}
              onChange={(px, pct) => {
                setCrop(pct);
                setPixelCrop(px);
              }}
              keepSelection
              ruleOfThirds={false}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img ref={imgRef} src={src} alt="考卷照片" onLoad={onImageLoad} className="max-w-full" />
            </ReactCrop>
          </div>

          <div className="grid grid-cols-1 gap-3">
            <label className="text-sm">
              科目（選填，留空自動判斷）
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="例如：數學"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
              />
            </label>
            <label className="text-sm">
              備註（選填，例如錯的原因）
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="例如：粗心算錯、觀念不懂"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
              />
            </label>
          </div>

          <button
            onClick={submit}
            disabled={busy}
            className="w-full py-4 rounded-2xl bg-emerald-600 text-white text-lg font-semibold disabled:opacity-60"
          >
            {busy ? "辨識中，請稍候…" : "✅ 儲存這題錯題"}
          </button>
          {saved.length > 0 && !busy && (
            <p className="text-sm text-slate-500 text-center">
              同一張考卷還有其他錯題？直接移動框線再按一次儲存。
            </p>
          )}
        </>
      )}

      {error && <p className="text-red-600">{error}</p>}

      {saved.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">剛剛新增的錯題（{saved.length}）</h2>
          {saved.map((q) => (
            <Link
              key={q.id}
              href={`/questions/${q.id}`}
              className="block rounded-xl bg-white border border-slate-200 p-4 space-y-2"
            >
              <Tags q={q} />
              <QuestionBody q={q} showImage={false} />
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
