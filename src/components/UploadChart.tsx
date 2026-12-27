"use client";

import { useLayoutEffect, useRef } from "react";
import type { WrongQuestion } from "@/lib/types";
import { addDays, dayKey } from "@/lib/schedule";

const MIN_DAYS = 14; // 剛開始用、紀錄還少時也至少顯示兩週
const BAR_MAX = 96; // 最高的柱子（px）

/** 每日上傳題數：一天一根柱子，最右邊是今天，往左滑看以前的紀錄。 */
export function UploadChart({ questions }: { questions: WrongQuestion[] }) {
  const scroller = useRef<HTMLDivElement>(null);
  const today = dayKey();
  const counts = new Map<string, number>();
  let start = addDays(today, 1 - MIN_DAYS);
  for (const q of questions) {
    const d = dayKey(Date.parse(q.createdAt));
    counts.set(d, (counts.get(d) ?? 0) + 1);
    if (d < start) start = d;
  }
  const days: string[] = [];
  for (let d = start; d <= today; d = addDays(d, 1)) days.push(d);
  const max = Math.max(1, ...counts.values());
  const week = days.slice(-7).reduce((n, d) => n + (counts.get(d) ?? 0), 0);

  // 一打開就停在最右邊（今天）
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [days.length]);

  return (
    <section>
      <div className="flex items-baseline justify-between mb-2">
        <h2 className="text-xs text-slate-400">每日上傳題數</h2>
        <span className="text-xs text-slate-400">近 7 天共 {week} 題</span>
      </div>
      <div className="border-y border-slate-100 py-3">
        <div
          ref={scroller}
          tabIndex={0}
          role="group"
          aria-label="每日上傳題數，可左右捲動"
          className="overflow-x-auto overscroll-x-contain"
        >
          <ol className="flex w-max min-w-full justify-end">
            {days.map((d) => {
              const n = counts.get(d) ?? 0;
              const label = `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
              return (
                <li key={d} aria-label={`${label}，${n} 題`} className="w-10 shrink-0 text-center text-xs tabular-nums">
                  <div
                    className="flex flex-col items-center justify-end border-b border-slate-200"
                    style={{ height: BAR_MAX + 24 }}
                  >
                    <span className={`mb-1 ${n ? "font-medium text-slate-900" : "text-slate-300"}`}>{n}</span>
                    {n > 0 && (
                      <div
                        className="w-5 rounded-t bg-slate-700"
                        style={{ height: Math.max(4, Math.round((n / max) * BAR_MAX)) }}
                      />
                    )}
                  </div>
                  <span className={`mt-1.5 block ${d === today ? "font-medium text-slate-900" : "text-slate-400"}`}>
                    {d === today ? "今天" : label}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
