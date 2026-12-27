"use client";

import { useState } from "react";
import type { WrongQuestion } from "@/lib/types";
import { addDays, dayKey } from "@/lib/schedule";
import { useReviewDays } from "@/lib/review-days";

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

/** 月份往前或往後（YYYY-MM）。 */
function shiftMonth(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

const MARKS = {
  done: { color: "text-emerald-600", path: "M3 8.5l3.5 3.5L13 4.5", label: "全部做完" },
  partial: { color: "text-yellow-500", path: "M8 3l5.5 9.5h-11z", label: "有複習，沒做完" },
  missed: { color: "text-rose-400", path: "M4 4l8 8M12 4l-8 8", label: "沒複習" },
} as const;

function Mark({ kind }: { kind: keyof typeof MARKS }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={`size-4 ${MARKS[kind].color}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={MARKS[kind].path} />
    </svg>
  );
}

/** 複習日曆：當天的題目全部做完打勾，有複習但沒做完是三角形，沒複習打叉。今天還沒過完，沒複習前先不打叉。 */
export function ReviewCalendar({ questions }: { questions: WrongQuestion[] }) {
  const { days, unfinished, since } = useReviewDays(questions);
  const today = dayKey();
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);

  const earliest = [...days, ...questions.map((q) => dayKey(Date.parse(q.createdAt)))].reduce(
    (a, b) => (b < a ? b : a),
    today,
  );
  const [y, m] = month.split("-").map(Number);
  const first = `${month}-01`;
  const blanks = new Date(first).getUTCDay();
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = Array.from({ length }, (_, i) => addDays(first, i));
  const count = cells.filter((d) => days.has(d)).length;
  // 開始記錄之前的日子，沒有紀錄不代表沒複習，所以留白
  const hasUnknown = since !== null && cells.some((d) => d >= earliest && d < since && !days.has(d));

  return (
    <section>
      <div className="flex items-baseline justify-between mb-2">
        <h2 className="text-xs text-slate-400">複習日曆</h2>
        <span className="text-xs text-slate-400">
          {month === thisMonth ? "這個月" : `${m} 月`}複習了 {count} 天
        </span>
      </div>
      <div className="border-y border-slate-100 py-3">
        <div className="flex items-center justify-between">
          <button
            onClick={() => setMonth(shiftMonth(month, -1))}
            disabled={month <= earliest.slice(0, 7)}
            aria-label="上個月"
            className="size-10 text-lg text-slate-500 disabled:opacity-25"
          >
            ‹
          </button>
          <span className="text-sm font-medium" aria-live="polite">
            {y} 年 {m} 月
          </span>
          <button
            onClick={() => setMonth(shiftMonth(month, 1))}
            disabled={month >= thisMonth}
            aria-label="下個月"
            className="size-10 text-lg text-slate-500 disabled:opacity-25"
          >
            ›
          </button>
        </div>
        <div className="grid grid-cols-7 text-center text-xs text-slate-400 mt-1" aria-hidden>
          {WEEKDAYS.map((w) => (
            <span key={w} className="py-1">{w}</span>
          ))}
        </div>
        <ol className="grid grid-cols-7">
          {cells.map((d, i) => {
            const kind = days.has(d)
              ? unfinished.has(d) ? "partial" : "done"
              : since !== null && d >= since && d < today ? "missed" : null;
            const status = kind ? MARKS[kind].label : d === today ? "今天還沒複習" : "沒有紀錄";
            return (
              <li
                key={d}
                style={i === 0 ? { gridColumnStart: blanks + 1 } : undefined}
                aria-label={`${m} 月 ${i + 1} 日，${status}`}
                aria-current={d === today ? "date" : undefined}
                className="flex h-12 flex-col items-center gap-0.5 pt-1"
              >
                <span
                  className={`flex size-5 items-center justify-center rounded-full text-xs tabular-nums ${
                    d === today ? "bg-slate-900 text-white" : d > today ? "text-slate-300" : "text-slate-500"
                  }`}
                >
                  {i + 1}
                </span>
                {kind && <Mark kind={kind} />}
              </li>
            );
          })}
        </ol>
        <ul className="mt-2 flex justify-center gap-4 text-xs text-slate-400">
          {(["done", "partial", "missed"] as const).map((k) => (
            <li key={k} className="flex items-center gap-1">
              <Mark kind={k} />
              {MARKS[k].label}
            </li>
          ))}
        </ul>
        {hasUnknown && (
          <p className="mt-2 text-xs text-slate-400">
            {Number(since!.slice(5, 7))}/{Number(since!.slice(8))} 才開始記錄，更早的日子留白表示查不到紀錄。
          </p>
        )}
      </div>
    </section>
  );
}
