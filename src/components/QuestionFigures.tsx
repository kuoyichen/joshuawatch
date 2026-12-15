"use client";

import { useEffect, useState } from "react";
import type { WrongQuestion } from "@/lib/types";
import { upsertCachedQuestion } from "@/lib/question-cache";

type Box = { x: number; y: number; w: number; h: number };

// 題目文字裡的圖標記，例如［圖：圖 10 二氧化碳相圖，橫軸為溫度…］或 [圖 10]
const FIGURE_MARK_RE = /[［\[]\s*圖\s*[：:]?([^］\]]*)[］\]]/g;

export function hasFigureMark(text: string): boolean {
  return new RegExp(FIGURE_MARK_RE.source).test(text);
}

/** 圖已經直接顯示時，把題目裡冗長的圖片文字描述縮成［圖 10］。 */
export function shortenFigureText(text: string): string {
  return text.replace(FIGURE_MARK_RE, (_m, inner: string) => {
    const label = inner.trim().match(/^圖\s*([0-9０-９一二三四五六七八九十]+|[A-Za-z]+)?/);
    const num = label?.[1] ?? inner.trim().match(/^([0-9０-９]+)/)?.[1];
    return num ? `［圖 ${num}］` : "［圖］";
  });
}

export function imageSrc(q: WrongQuestion) {
  // public 的圖片直接從 Blob CDN 載入，不用繞經伺服器
  return q.imageAccess === "public" ? q.imageUrl : `/api/questions/${q.id}/image`;
}

/** 用 CSS 從原始照片中只顯示 box 範圍（不必另外存一張截圖）。 */
function FigureCrop({ src, box, label }: { src: string; box: Box; label: string }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  return (
    <figure className="space-y-1">
      <div
        className="relative overflow-hidden rounded-lg border border-slate-100 bg-white mx-auto"
        style={{
          aspectRatio: size ? `${box.w * size.w} / ${box.h * size.h}` : "4 / 3",
          maxWidth: size ? `${Math.max(240, box.w * size.w * 1.5)}px` : undefined,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={label}
          onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          className="absolute max-w-none"
          style={{
            width: `${100 / box.w}%`,
            height: `${100 / box.h}%`,
            left: `${(-box.x / box.w) * 100}%`,
            top: `${(-box.y / box.h) * 100}%`,
            visibility: size ? "visible" : "hidden",
          }}
        />
      </div>
      {label && <figcaption className="text-center text-xs text-slate-400">{label}</figcaption>}
    </figure>
  );
}

/**
 * 顯示題目中的圖：從原始照片截出圖的範圍。
 * 舊錯題還沒偵測過圖時，先顯示整張照片，同時在背景請伺服器補找圖的位置。
 */
export function QuestionFigures({ q, photoShown }: { q: WrongQuestion; photoShown: boolean }) {
  // 背景補找到的圖（依題目 id 記錄，換題時不會沿用上一題的結果）
  const [detected, setDetected] = useState<{ id: string; figures: WrongQuestion["figures"] } | null>(null);
  const figures = detected?.id === q.id ? detected.figures : q.figures;
  const needsDetect = q.figures === undefined && hasFigureMark(q.questionText);

  useEffect(() => {
    if (!needsDetect) return;
    let alive = true;
    fetch(`/api/questions/${q.id}/figures`, { method: "POST" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { question?: WrongQuestion } | null) => {
        if (!d?.question || !alive) return;
        setDetected({ id: q.id, figures: d.question.figures });
        upsertCachedQuestion(d.question);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [q.id, needsDetect]);

  const src = imageSrc(q);
  if (figures && figures.length > 0) {
    return (
      <div className="space-y-3">
        {figures.map((f, i) => (
          <FigureCrop key={i} src={src} box={f.box} label={f.label} />
        ))}
      </div>
    );
  }
  // 題目提到圖但沒找到圖的位置：直接附上整張照片，至少看得到原圖
  if (!photoShown && hasFigureMark(q.questionText)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="題目照片" className="w-full rounded-lg border border-slate-100" />;
  }
  return null;
}
