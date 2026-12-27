"use client";

import { useEffect, useRef, useState } from "react";
import type { PercentCrop } from "react-image-crop";
import { PhotoCropper } from "@/components/PhotoCropper";
import type { Box } from "@/lib/figures";

const MIN_SIDE = 1; // 框的邊長至少要有照片的 1%，避免誤觸存成看不見的圖

/** 打開原照片，重新框選一張圖的範圍。用原生 dialog，手機的返回鍵只會關掉這一層。 */
export function FigureRecropper({
  src,
  label,
  box,
  onDone,
  onClose,
}: {
  src: string;
  label: string;
  box: Box;
  onDone: (box: Box) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [aspect, setAspect] = useState<number>();
  // 從目前的範圍開始調整
  const [crop, setCrop] = useState<PercentCrop | undefined>({
    unit: "%",
    x: box.x * 100,
    y: box.y * 100,
    width: box.w * 100,
    height: box.h * 100,
  });
  const valid = !!crop && crop.width >= MIN_SIDE && crop.height >= MIN_SIDE;

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  function done() {
    if (!valid) return;
    onDone({ x: crop.x / 100, y: crop.y / 100, w: crop.width / 100, h: crop.height / 100 });
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-label={`重新框選${label || "這張圖"}`}
      className="h-dvh max-h-none w-screen max-w-none overflow-y-auto overscroll-contain bg-white text-sm text-slate-900"
    >
      <div className="mx-auto max-w-3xl space-y-3 px-5 py-4">
        <p className="text-slate-600">
          重新框選{label ? `「${label}」` : "這張圖"}：拖曳邊角調整範圍，或直接在照片上重新框一次。
        </p>
        {/* 直的照片縮到一個畫面放得下，下面的按鈕才不用捲動 */}
        <div className="mx-auto" style={aspect ? { maxWidth: `max(16rem, calc((100dvh - 12rem) * ${aspect}))` } : undefined}>
          <PhotoCropper
            src={src}
            crop={crop}
            onChange={setCrop}
            onLoad={() => {
              const img = imgRef.current;
              if (img) setAspect(img.naturalWidth / img.naturalHeight);
            }}
            imgRef={imgRef}
          />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={done}
            disabled={!valid}
            className="flex-1 rounded-xl bg-slate-900 py-2 text-white disabled:opacity-50"
          >
            用這個範圍
          </button>
          <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-slate-300 py-2">
            取消
          </button>
        </div>
      </div>
    </dialog>
  );
}
