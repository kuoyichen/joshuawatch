"use client";

import type { WrongQuestion } from "@/lib/types";
import { dayKey } from "@/lib/schedule";
import { DailyBars } from "@/components/DailyBars";

/** 每日上傳題數。 */
export function UploadChart({ questions }: { questions: WrongQuestion[] }) {
  const counts = new Map<string, number>();
  for (const q of questions) {
    const d = dayKey(Date.parse(q.createdAt));
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  return <DailyBars title="每日上傳題數" counts={counts} barClass="bg-slate-700" />;
}
