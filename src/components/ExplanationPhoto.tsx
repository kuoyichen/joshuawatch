"use client";

import { useEffect, useRef, useState } from "react";
import type { PercentCrop } from "react-image-crop";
import type { WrongQuestion } from "@/lib/types";
import { PhotoCropper } from "@/components/PhotoCropper";
import { cropToBlob } from "@/lib/crop";
import { apiUrl } from "@/lib/site";

const secondary = "w-full rounded-xl border border-slate-300 bg-white py-2 disabled:opacity-50";

/** 拍下（或從相簿選）這題附的詳解，框選後換掉目前的詳解。 */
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

  function close() {
    setOpen(false);
    setSrc(null);
    setError("");
  }

  async function submit() {
    if (!imgRef.current || !crop?.width || !crop.height) return;
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("image", await cropToBlob(imgRef.current, crop), "explanation.jpg");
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
          {src ? "重新拍照" : "拍照"}
        </button>
        <button type="button" onClick={() => galleryRef.current?.click()} disabled={busy} className={secondary}>
          從相簿選
        </button>
      </div>

      {src && (
        <>
          <p className="text-slate-600">框住這一題的詳解（文字和附圖），框好後按「換成這份詳解」。</p>
          <PhotoCropper
            key={src}
            src={src}
            crop={crop}
            onChange={setCrop}
            onLoad={() => setCrop({ unit: "%", x: 5, y: 5, width: 90, height: 90 })}
            imgRef={imgRef}
          />
          <button
            type="button"
            onClick={submit}
            disabled={busy || disabled || !crop?.width || !crop.height}
            className="w-full rounded-xl bg-slate-900 py-2.5 font-medium text-white disabled:opacity-50"
          >
            {busy ? "詳解辨識中…" : "換成這份詳解"}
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
