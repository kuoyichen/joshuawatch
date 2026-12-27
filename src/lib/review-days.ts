"use client";

import { useEffect, useMemo, useState } from "react";
import { dayKey } from "./schedule";
import { sessionDays } from "./review-session";
import type { WrongQuestion } from "./types";
import { apiUrl } from "@/lib/site";

const STORAGE_KEY = "wq:review-days:v1";

interface ReviewDays {
  days: string[];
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

/**
 * 有複習的日期。伺服器記錄全部日期；手機上看得出來、伺服器卻沒有的日子會補存上去，
 * 免得之後同一題又複習一次，舊的日期就被蓋掉。只能在瀏覽器端渲染時使用。
 */
export function useReviewDays(questions: WrongQuestion[]) {
  const [saved, setSaved] = useState(readStored);
  const local = useMemo(() => localDays(questions), [questions]);
  const localKey = local.join(",");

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
  }, [localKey]);

  const days = useMemo(() => new Set([...saved.days, ...local]), [saved, local]);
  return { days, since: saved.since };
}
