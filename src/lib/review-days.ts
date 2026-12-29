"use client";

import { useEffect, useMemo, useState } from "react";
import { dayKey, isDue, overdueDays } from "./schedule";
import { sessionDays } from "./review-session";
import type { WrongQuestion } from "./types";
import { apiUrl } from "@/lib/site";

const STORAGE_KEY = "wq:review-days:v3";

interface ReviewDays {
  days: string[];
  unfinished?: string[]; // 有到期題目沒做完的日期（之後才補做的題目，伺服器會記住拖過哪些天）
  done?: Record<string, number>; // 每天做完幾題到期的題目
  left?: Record<string, number>; // 每天沒做、後來才補做的題數（不含現在還沒做的）
  countsSince?: string; // 開始記錄題數的日期
  since: string | null; // 開始記錄的日期；更早的日子沒有紀錄時，不能當成沒複習
}

function readStored(): ReviewDays {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { days: [], since: null };
}

async function call(init?: RequestInit): Promise<ReviewDays> {
  const res = await fetch(apiUrl("/api/review-days"), init);
  if (!res.ok) throw new Error(`讀取失敗（${res.status}）`);
  return res.json();
}

/** 手機上看得出來有複習的日期：每題最後一次作答的日子，加上最近幾天的作答紀錄。 */
function localDays(questions: WrongQuestion[]): string[] {
  const reviewed = questions.flatMap((q) => (q.lastReviewedAt ? [dayKey(Date.parse(q.lastReviewedAt))] : []));
  return [...new Set([...reviewed, ...sessionDays()])];
}

/** 現在還沒做的到期題目，讓哪些日子沒做完、各剩幾題（包含今天）。 */
function pendingDays(questions: WrongQuestion[]): Map<string, number> {
  const counts = new Map<string, number>();
  const today = dayKey();
  for (const q of questions.filter((x) => isDue(x))) {
    for (const d of [...overdueDays(q), today]) counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  return counts;
}

/**
 * 有複習的日期（days），以及其中當天題目沒全部做完的日期（unfinished）。伺服器記錄全部日期；手機上看得出來、伺服器卻沒有的日子會補存上去，
 * 免得之後同一題又複習一次，舊的日期就被蓋掉。只能在瀏覽器端渲染時使用。
 */
export function useReviewDays(questions: WrongQuestion[]) {
  const [saved, setSaved] = useState(readStored);
  const local = useMemo(() => localDays(questions), [questions]);
  const localKey = local.join(",");
  const pending = useMemo(() => pendingDays(questions), [questions]);
  const pendingKey = [...pending].join(";");

  useEffect(() => {
    let cancelled = false;
    const known = localKey ? localKey.split(",") : [];
    call()
      .then((remote) => {
        const missing = known.filter((d) => !remote.days.includes(d));
        if (missing.length === 0 && remote.since) return remote;
        return call({
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ days: missing }),
        });
      })
      .then((next) => {
        if (cancelled) return;
        setSaved(next);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {}
      })
      .catch(() => {
        // 連不上時先用手機上的紀錄
      });
    return () => {
      cancelled = true;
    };
  }, [localKey, pendingKey]); // 補做拖欠的題目後要重新拿伺服器記下的「沒做完」日期

  const days = useMemo(() => new Set([...saved.days, ...local]), [saved, local]);
  const unfinished = useMemo(() => new Set([...(saved.unfinished ?? []), ...pending.keys()]), [saved, pending]);

  /** 某天到期的題目做完幾題、共幾題；開始記錄題數之前的日子為 null。 */
  function progress(day: string): { done: number; total: number } | null {
    if (!saved.countsSince || day < saved.countsSince) return null;
    const done = saved.done?.[day] ?? 0;
    return { done, total: done + (saved.left?.[day] ?? 0) + (pending.get(day) ?? 0) };
  }

  return { days, unfinished, progress, since: saved.since };
}
