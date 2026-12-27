"use client";

import { useEffect, useState } from "react";
import type { PracticeSession } from "./practice";
import { savedAnswerTimes } from "./review-session";
import { apiUrl } from "@/lib/site";

const STORAGE_KEY = "wq:practice-sessions:v1";
const SYNCED_KEY = "wq:practice-synced:v1"; // 這台裝置的舊作答紀錄已經補存到伺服器

function readStored(): PracticeSession[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return null;
}

async function call(init?: RequestInit): Promise<PracticeSession[]> {
  const res = await fetch(apiUrl("/api/practice-sessions"), init);
  if (!res.ok) throw new Error(`讀取失敗（${res.status}）`);
  return (await res.json()).sessions;
}

async function load(): Promise<PracticeSession[]> {
  let synced = true;
  try {
    synced = localStorage.getItem(SYNCED_KEY) !== null;
  } catch {}
  if (synced) return call();
  // 第一次打開：把手機上還留著的最近幾天作答時間補存上去
  const sessions = await call({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ answers: savedAnswerTimes() }),
  });
  try {
    localStorage.setItem(SYNCED_KEY, "1");
  } catch {}
  return sessions;
}

/** 每次上線練習的時段與題數（由早到晚）；還沒讀到時 sessions 是 null。只能在瀏覽器端渲染時使用。 */
export function usePracticeSessions() {
  const [sessions, setSessions] = useState(readStored);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    load()
      .then((next) => {
        if (cancelled) return;
        setSessions(next);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {}
      })
      .catch(() => {
        if (!cancelled) setFailed(true); // 連不上時先用上次的紀錄
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { sessions, failed };
}
