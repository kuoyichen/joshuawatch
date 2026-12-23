"use client";

import type { WrongQuestion } from "@/lib/types";
import { labeledOption } from "@/lib/options";
import { MathText } from "@/components/MathText";
import {
  OptionFigures,
  QuestionFigures,
  hasFigureMark,
  imageSrc,
  optionText,
  shortenFigureText,
  useSplitFigures,
} from "@/components/QuestionFigures";

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("zh-TW", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function Tags({ q }: { q: WrongQuestion }) {
  return (
    <p className="text-xs text-slate-400 tracking-wide">
      {[q.subject, q.topic, q.questionType].filter(Boolean).join(" · ")}
      {q.mastered && <span className="ml-2 text-emerald-600">已精熟</span>}
    </p>
  );
}

export function QuestionBody({
  q,
  showImage = true,
  showOptions = true,
}: {
  q: WrongQuestion;
  showImage?: boolean;
  showOptions?: boolean;
}) {
  // 圖會直接顯示，題目文字裡冗長的圖片描述縮成［圖 10］
  const text = hasFigureMark(q.questionText) ? shortenFigureText(q.questionText) : q.questionText;
  const { byOption } = useSplitFigures(q);
  return (
    <div className="space-y-3">
      <p className="whitespace-pre-wrap leading-relaxed text-[17px]"><MathText text={text} /></p>
      <QuestionFigures q={q} photoShown={showImage} />
      {showOptions && q.options.length > 0 && (
        <ul className="space-y-1">
          {q.options.map((o, i) => (
            <li key={i} className="px-3 py-2 rounded-lg border border-slate-200 flex items-start gap-3">
              <span className="shrink-0"><MathText text={optionText(labeledOption(o, i), byOption[i].length > 0)} /></span>
              <OptionFigures q={q} figures={byOption[i]} />
            </li>
          ))}
        </ul>
      )}
      {showImage && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageSrc(q)}
          alt="錯題原始照片"
          className="w-full rounded-lg border border-slate-100"
        />
      )}
    </div>
  );
}
