"use client";

import type { Concept } from "@/lib/types";
import { apiUrl } from "@/lib/site";
import { MathText } from "@/components/MathText";
import { FigureCrop, hasFigureMark, shortenFigureText } from "@/components/QuestionFigures";

export function conceptImageSrc(c: Concept) {
  return c.imageAccess === "public" ? c.imageUrl : apiUrl(`/api/concepts/${c.id}/image`);
}

/** 觀念的標題、文字內容，以及從照片截下來的附圖。 */
export function ConceptBody({ c }: { c: Concept }) {
  const src = conceptImageSrc(c);
  return (
    <div className="space-y-3">
      <h4 className="text-[17px] font-semibold"><MathText text={c.title} /></h4>
      <p className="whitespace-pre-wrap leading-relaxed"><MathText text={shortenFigureText(c.content)} /></p>
      {c.figures.map((f, i) => (
        <FigureCrop key={i} src={src} box={f.box} label={f.label} />
      ))}
      {/* 內容提到圖但沒找到圖的位置：直接附上整張照片 */}
      {c.figures.length === 0 && hasFigureMark(c.content) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="觀念照片" className="w-full rounded-lg border border-slate-100" />
      )}
      {c.note && <p className="text-sm text-slate-500">備註：{c.note}</p>}
    </div>
  );
}
