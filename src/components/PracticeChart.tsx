"use client";

import { useLayoutEffect, useRef } from "react";
import { addDays, dayKey } from "@/lib/schedule";
import { SESSION_GAP_MINUTES, type PracticeSession } from "@/lib/practice";
import { usePracticeSessions } from "@/lib/practice-sessions";

const CELL = 84; // 每次練習佔的寬度（px）
const TOP = 26; // 最高點上方留給題數的空間
const PLOT = 96; // 最高點到底線的高度

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Taipei",
  hour: "numeric",
  minute: "2-digit",
  hourCycle: "h23",
});
const time = (t: number) => clock.format(t).replace(/^0(\d)/, "$1");

function range(s: PracticeSession) {
  const [a, b] = [time(s.start), time(s.end)];
  return a === b ? a : `${a}–${b}`;
}

/** 練習時段：每次上線練習是折線上的一個點，最右邊是最近一次，往左滑看以前的紀錄。 */
export function PracticeChart() {
  const { sessions, failed } = usePracticeSessions();
  const scroller = useRef<HTMLDivElement>(null);
  const list = sessions ?? [];
  const today = dayKey();
  const weekStart = addDays(today, -6);
  const week = list.reduce((n, s) => (dayKey(s.start) >= weekStart ? n + s.count : n), 0);
  const max = Math.max(1, ...list.map((s) => s.count));
  const y = (s: PracticeSession) => TOP + PLOT * (1 - s.count / max);

  // 一打開就停在最右邊（最近一次）
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [list.length]);

  return (
    <section>
      <div className="flex items-baseline justify-between mb-2">
        <h2 className="text-xs text-slate-400">每次練習題數</h2>
        {list.length > 0 && <span className="text-xs text-slate-400">近 7 天共 {week} 題</span>}
      </div>
      <div className="border-y border-slate-100 py-3">
        {list.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">
            {sessions ? "還沒有練習紀錄，做完第一題就會出現。" : failed ? "暫時讀不到練習紀錄。" : "讀取中…"}
          </p>
        ) : (
          <>
            <div
              ref={scroller}
              tabIndex={0}
              role="group"
              aria-label="每次練習題數，可左右捲動"
              className="overflow-x-auto overscroll-x-contain"
            >
              <ol className="flex w-max min-w-full justify-end">
                {list.map((s, i) => {
                  const day = dayKey(s.start);
                  const date = day === today ? "今天" : `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`;
                  const cy = y(s);
                  const mid = CELL / 2;
                  // 每格只畫自己這一段：從和前一點的中間，經過這一點，到和後一點的中間
                  const line = [
                    ...(i > 0 ? [`0,${(y(list[i - 1]) + cy) / 2}`] : []),
                    `${mid},${cy}`,
                    ...(i < list.length - 1 ? [`${CELL},${(cy + y(list[i + 1])) / 2}`] : []),
                  ].join(" ");
                  return (
                    <li
                      key={s.start}
                      aria-label={`${date} ${range(s)}，${s.count} 題`}
                      className="shrink-0 text-center text-xs tabular-nums"
                      style={{ width: CELL }}
                    >
                      <svg
                        width={CELL}
                        height={TOP + PLOT + 6}
                        className="block overflow-visible border-b border-slate-200"
                        aria-hidden
                      >
                        <polyline points={line} className="fill-none stroke-slate-700" strokeWidth="2" strokeLinejoin="round" />
                        <circle cx={mid} cy={cy} r="4.5" className="fill-slate-700 stroke-white" strokeWidth="2" />
                        <text x={mid} y={cy - 11} textAnchor="middle" className="fill-slate-900 font-medium">
                          {s.count}
                        </text>
                      </svg>
                      <span className={`mt-1.5 block ${day === today ? "font-medium text-slate-900" : "text-slate-500"}`}>
                        {date}
                      </span>
                      <span className="block text-slate-400">{range(s)}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
            <p className="mt-2 text-xs text-slate-400">超過 {SESSION_GAP_MINUTES} 分鐘沒作答，就算另一次練習。</p>
          </>
        )}
      </div>
    </section>
  );
}
