"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { WrongQuestion } from "@/lib/types";
import { upsertCachedQuestion } from "@/lib/question-cache";
import { FIGURE_MARK_RE, hasFigureMark, needsFigureDetect, splitFigures, stripFigureMarks, type Fig } from "@/lib/figures";
import { apiUrl } from "@/lib/site";

type Box = { x: number; y: number; w: number; h: number };

export { hasFigureMark };

/** 圖已經直接顯示時，把題目裡冗長的圖片文字描述縮成［圖 10］。 */
export function shortenFigureText(text: string): string {
  return text.replace(FIGURE_MARK_RE, (_m, inner: string) => {
    const label = inner.trim().match(/^圖\s*([0-9０-９一二三四五六七八九十]+|[A-Za-z]+)?/);
    const num = label?.[1] ?? inner.trim().match(/^([0-9０-９]+)/)?.[1];
    return num ? `［圖 ${num}］` : "［圖］";
  });
}

// 背景補找到的圖，依題目 id 記在這裡；題目文字區和作答區共用同一份，只會請伺服器找一次
const detected = new Map<string, Fig[]>();
const inflight = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** 取得題目的圖；舊錯題需要時會在背景請伺服器補找。 */
export function useQuestionFigures(q: WrongQuestion): Fig[] | undefined {
  useSyncExternalStore(subscribe, () => version, () => 0);
  const needs = needsFigureDetect(q);
  useEffect(() => {
    if (!needs || detected.has(q.id) || inflight.has(q.id)) return;
    inflight.add(q.id);
    fetch(apiUrl(`/api/questions/${q.id}/figures`), { method: "POST" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { question?: WrongQuestion } | null) => {
        if (!d?.question?.figures) return;
        detected.set(q.id, d.question.figures);
        version++;
        for (const l of listeners) l();
        upsertCachedQuestion(d.question);
      })
      .catch(() => {})
      .finally(() => inflight.delete(q.id));
  }, [q.id, needs]);
  return (needs && detected.get(q.id)) || q.figures;
}

/** 題目本身的圖與各選項自己的圖。 */
export function useSplitFigures(q: WrongQuestion) {
  const figures = useQuestionFigures(q);
  return { figures, ...splitFigures(q.options, figures ?? []) };
}

/** 用 CSS 從原始照片中只顯示 box 範圍（不必另外存一張截圖）。small：選項旁的小圖。 */
export function FigureCrop({ src, box, label, small = false }: { src: string; box: Box; label: string; small?: boolean }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const ratio = size ? (box.w * size.w) / (box.h * size.h) : 4 / 3;
  return (
    <figure
      className={small ? "shrink-0" : "space-y-1"}
      // 小圖固定約 5.5rem 高，寬度依圖的比例，太寬時縮到不超出選項
      style={small ? { width: `min(100%, ${(5.5 * ratio).toFixed(2)}rem)` } : undefined}
    >
      <div
        className={`relative overflow-hidden bg-white ${small ? "rounded-md border border-slate-200" : "rounded-lg border border-slate-100 mx-auto"}`}
        style={
          small
            ? { aspectRatio: `${ratio}`, width: "100%" }
            : {
                aspectRatio: size ? `${box.w * size.w} / ${box.h * size.h}` : "4 / 3",
                maxWidth: size ? `${Math.max(240, box.w * size.w * 1.5)}px` : undefined,
              }
        }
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
      {label && !small && <figcaption className="text-center text-xs text-slate-400">{label}</figcaption>}
    </figure>
  );
}

/** 選項旁邊附的小圖。 */
export function OptionFigures({ q, figures }: { q: WrongQuestion; figures: Fig[] }) {
  if (!figures.length) return null;
  const src = imageSrc(q);
  return (
    <span className="flex flex-wrap gap-2 flex-1 min-w-0">
      {figures.map((f, i) => (
        <FigureCrop key={i} src={src} box={f.box} label={f.label} small />
      ))}
    </span>
  );
}

/** 選項文字：有附小圖時拿掉［圖 A］標記，避免和小圖重複。 */
export function optionText(text: string, hasFigure: boolean) {
  return hasFigure ? stripFigureMarks(text) : text;
}

export function imageSrc(q: WrongQuestion) {
  // public 的圖片直接從 Blob CDN 載入，不用繞經伺服器
  return q.imageAccess === "public" ? q.imageUrl : apiUrl(`/api/questions/${q.id}/image`);
}

/**
 * 顯示題目本身的圖（選項自己的圖另外放在各選項旁邊）：從原始照片截出圖的範圍。
 * 舊錯題還沒偵測過圖時，先顯示整張照片，同時在背景請伺服器補找圖的位置。
 */
export function QuestionFigures({ q, photoShown }: { q: WrongQuestion; photoShown: boolean }) {
  const { figures, main } = useSplitFigures(q);
  const src = imageSrc(q);
  if (main.length > 0) {
    return (
      <div className="space-y-3">
        {main.map((f, i) => (
          <FigureCrop key={i} src={src} box={f.box} label={f.label} />
        ))}
      </div>
    );
  }
  if (figures && figures.length > 0) return null;
  // 題目提到圖但沒找到圖的位置：直接附上整張照片，至少看得到原圖
  if (!photoShown && (hasFigureMark(q.questionText) || q.options.some(hasFigureMark))) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="題目照片" className="w-full rounded-lg border border-slate-100" />;
  }
  return null;
}
