"use client";

import { useState } from "react";
import type { WrongQuestion } from "@/lib/types";
import { apiUrl } from "@/lib/site";
import { MathText } from "@/components/MathText";
import { FigureCrop, hasFigureMark, shortenFigureText } from "@/components/QuestionFigures";

/** 詳解內容。使用者自己拍的詳解會附上從照片截下來的圖，也可以看原始照片。 */
export function Explanation({ q }: { q: WrongQuestion }) {
  const [open, setOpen] = useState(false);
  const text = q.explanation ?? "";
  const photo = q.explanationPhoto;
  if (!photo) return <p className="whitespace-pre-wrap"><MathText text={text} /></p>;

  // 換過照片時網址要跟著變，瀏覽器才不會顯示快取裡的舊照片
  const src =
    photo.imageAccess === "public"
      ? photo.imageUrl
      : apiUrl(`/api/questions/${q.id}/explain/photo?v=${encodeURIComponent(photo.imageUrl.split("/").pop()!)}`);
  // 文字提到圖但沒找到圖的位置：直接附上整張照片
  const needsPhoto = photo.figures.length === 0 && hasFigureMark(text);

  return (
    <div className="space-y-3">
      <p className="whitespace-pre-wrap"><MathText text={shortenFigureText(text)} /></p>
      {photo.figures.map((f, i) => (
        <FigureCrop key={`${src}-${i}`} src={src} box={f.box} label={f.label} />
      ))}
      {(open || needsPhoto) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="詳解原始照片" className="w-full rounded-lg border border-slate-100" />
      )}
      {!needsPhoto && (
        <button type="button" onClick={() => setOpen(!open)} className="py-1 text-xs text-slate-400">
          {open ? "收起照片" : "看詳解原始照片"}
        </button>
      )}
    </div>
  );
}
