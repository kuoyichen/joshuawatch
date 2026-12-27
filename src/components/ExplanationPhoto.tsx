"use client";

import { useEffect, useRef, useState } from "react";
import type { PercentCrop } from "react-image-crop";
import type { WrongQuestion } from "@/lib/types";
import { PhotoCropper } from "@/components/PhotoCropper";
import { cropToCanvas, joinToBlob } from "@/lib/crop";
import { apiUrl } from "@/lib/site";

const secondary = "w-full rounded-xl border border-slate-300 bg-white py-2 disabled:opacity-50";

/** 詳解的其中一段。 */
interface Part {
  key: number;
  src: string; // 從哪張照片框的
  pct: PercentCrop; // 在照片上的位置，用來畫編號框
  canvas: HTMLCanvasElement;
  preview: string;
}

/**
 * 拍下（或從相簿選）這題附的詳解，框選後換掉目前的詳解。
 * 詳解分在不同欄、不同頁時可以框好幾段，依加入的順序接成一份。
 */
export function ExplanationPhoto({
  q,
  disabled,
  onDone,
}: {
  q: WrongQuestion;
  disabled?: boolean;
  /** correctOptions：詳解上寫的正確選項，沒寫則為空陣列。 */
  onDone: (updated: WrongQuestion, correctOptions: number[]) => void;
}) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [open, setOpen] = useState(false);
  const [src, setSrc] = useState<string | null>(null);
  const [crop, setCrop] = useState<PercentCrop>();
  const [parts, setParts] = useState<Part[]>([]);
  const nextKey = useRef(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => {
    if (src) URL.revokeObjectURL(src);
  }, [src]);

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setSrc(URL.createObjectURL(file));
    setCrop(undefined);
    setError("");
  }

  const hasCrop = Boolean(crop?.width && crop.height);
  const total = parts.length + (hasCrop ? 1 : 0);

  function addPart() {
    if (!imgRef.current || !src || !crop || !hasCrop) return;
    const canvas = cropToCanvas(imgRef.current, crop);
    const preview = canvas.toDataURL("image/jpeg", 0.7);
    setParts([...parts, { key: nextKey.current++, src, pct: crop, canvas, preview }]);
    // 清掉目前的框，讓使用者直接在照片上拖曳下一段
    setCrop(undefined);
  }

  function close() {
    setOpen(false);
    setParts([]);
    setSrc(null);
    setError("");
  }

  async function submit() {
    // 目前框著、還沒按「加入」的範圍算最後一段
    const canvases = parts.map((p) => p.canvas);
    if (imgRef.current && crop && hasCrop) canvases.push(cropToCanvas(imgRef.current, crop));
    if (canvases.length === 0) return;
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("image", await joinToBlob(canvases), "explanation.jpg");
      const res = await fetch(apiUrl(`/api/questions/${q.id}/explain/photo`), { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `上傳失敗（${res.status}）`);
      close();
      onDone(data.question, data.correctOptions ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "辨識詳解失敗");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} disabled={disabled} className={`mt-2 ${secondary}`}>
        拍詳解來替換
      </button>
    );
  }

  return (
    <div className="mt-3 space-y-3">
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
      <input ref={galleryRef} type="file" accept="image/*" hidden onChange={onFile} />
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => cameraRef.current?.click()} disabled={busy} className={secondary}>
          {parts.length ? "再拍一張" : src ? "重新拍照" : "拍照"}
        </button>
        <button type="button" onClick={() => galleryRef.current?.click()} disabled={busy} className={secondary}>
          從相簿選
        </button>
      </div>

      {src && (
        <>
          <p className="text-slate-600">
            {parts.length
              ? `接著框第 ${parts.length + 1} 段；在另一頁的話，可以再拍一張。全部框好後按「換成這份詳解」。`
              : "框住這一題的詳解（文字和附圖），框好後按「換成這份詳解」。詳解分成好幾處時，照閱讀順序一段一段框。"}
          </p>
          <PhotoCropper
            key={src}
            src={src}
            crop={crop}
            onChange={setCrop}
            onLoad={() => setCrop({ unit: "%", x: 5, y: 5, width: 90, height: 90 })}
            imgRef={imgRef}
          >
            {parts.map(
              (p, i) =>
                p.src === src && (
                  <div
                    key={p.key}
                    className="pointer-events-none absolute border border-emerald-500 bg-emerald-500/15"
                    style={{
                      left: `${p.pct.x}%`,
                      top: `${p.pct.y}%`,
                      width: `${p.pct.width}%`,
                      height: `${p.pct.height}%`,
                    }}
                  >
                    <span className="absolute left-0 top-0 rounded-br bg-slate-900 px-1.5 py-0.5 text-xs font-bold text-white">
                      {i + 1}
                    </span>
                  </div>
                ),
            )}
          </PhotoCropper>
          <button type="button" onClick={addPart} disabled={busy || !hasCrop} className={secondary}>
            還有其他段，先加入這段（第 {parts.length + 1} 段）
          </button>
          {parts.length > 0 && (
            <ul className="grid grid-cols-3 gap-2">
              {parts.map((p, i) => (
                <li key={p.key} className="relative rounded-lg border border-slate-200 bg-white p-1">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.preview} alt={`第 ${i + 1} 段`} className="h-20 w-full object-contain" />
                  <p className="mt-1 text-center text-xs">第 {i + 1} 段</p>
                  <button
                    type="button"
                    onClick={() => setParts(parts.filter((x) => x.key !== p.key))}
                    disabled={busy}
                    aria-label={`移除第 ${i + 1} 段`}
                    className="absolute -right-2 -top-2 h-6 w-6 rounded-full bg-slate-700 text-xs text-white"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={submit}
            disabled={busy || disabled || total === 0}
            className="w-full rounded-xl bg-slate-900 py-2.5 font-medium text-white disabled:opacity-50"
          >
            {busy ? "詳解辨識中…" : total > 1 ? `換成這份詳解（共 ${total} 段）` : "換成這份詳解"}
          </button>
        </>
      )}
      {error && <p className="text-rose-600">{error}</p>}
      <button type="button" onClick={close} disabled={busy} className="w-full py-1 text-slate-500">
        取消
      </button>
    </div>
  );
}
