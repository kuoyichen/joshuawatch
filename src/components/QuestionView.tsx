"use client";

import type { WrongQuestion } from "@/lib/types";
import { labeledOption } from "@/lib/options";
import { MathText } from "@/components/MathText";
import {
  OptionFigures,
  QuestionFigures,
  imageSrc,
  optionText,
  questionDisplayText,
  useSplitFigures,
} from "@/components/QuestionFigures";

const LONG_TEXT = 480; // 手機上大約 12 行

/** 題目太長（例如附文章的閱讀題）時，文章用小一點的字，最後的提問維持原本大小。 */
function splitPassage(text: string): { passage: string; question: string } {
  // 中文字的寬度大約是英文字母的兩倍；LaTeX 指令不算長度
  const width = (s: string) =>
    [...s.replace(/\\[a-zA-Z]+|[{}$]/g, "")].reduce((sum, c) => sum + (c > "\u2e7f" ? 2 : 1), 0);
  if (width(text) < LONG_TEXT) return { passage: "", question: text };
  const cut = text.trimEnd().lastIndexOf("\n\n");
  const question = text.slice(cut).trim();
  if (cut < 0 || width(question) >= LONG_TEXT / 2) return { passage: text, question: "" };
  return { passage: text.slice(0, cut), question };
}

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
  const { figures, byOption, optionHasFigure } = useSplitFigures(q);
  const { passage, question } = splitPassage(questionDisplayText(q, figures));
  return (
    <div className="space-y-3">
      {passage && <p className="whitespace-pre-wrap leading-relaxed text-sm"><MathText text={passage} /></p>}
      {question && <p className="whitespace-pre-wrap leading-relaxed text-[17px]"><MathText text={question} /></p>}
      <QuestionFigures q={q} photoShown={showImage} />
      {showOptions && q.options.length > 0 && (
        <ul className="space-y-1">
          {q.options.map((o, i) => (
            <li key={i} className="px-3 py-2 rounded-lg border border-slate-200 flex items-start gap-3">
              <span className="shrink-0"><MathText text={optionText(labeledOption(o, i), optionHasFigure[i])} /></span>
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
