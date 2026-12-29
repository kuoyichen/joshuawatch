"use client";

import { dayKey } from "@/lib/schedule";
import { usePracticeSessions } from "@/lib/practice-sessions";
import { DailyBars } from "@/components/DailyBars";

const TITLE = "每日練習題數";

/** 每日練習題數：把當天每次練習的題數加起來。 */
export function PracticeChart() {
  const { sessions, failed } = usePracticeSessions();

  // 還沒讀到紀錄時不畫圖，免得看起來像每天都是 0 題
  if (!sessions) {
    return (
      <section>
        <h2 className="text-xs text-slate-400 mb-2">{TITLE}</h2>
        <p className="border-y border-slate-100 py-9 text-center text-sm text-slate-400">
          {failed ? "暫時讀不到練習紀錄。" : "讀取中…"}
        </p>
      </section>
    );
  }

  const counts = new Map<string, number>();
  for (const s of sessions) {
    const d = dayKey(s.start);
    counts.set(d, (counts.get(d) ?? 0) + s.count);
  }
  return <DailyBars title={TITLE} counts={counts} barClass="bg-[#9db6d3]" />;
}
