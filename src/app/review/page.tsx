"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import type { WrongQuestion } from "@/lib/types";
import { QuestionBody, Tags, formatDateTime } from "@/components/QuestionView";
import { AnswerForm } from "@/components/AnswerForm";
import { isDue, stageOf, STAGE_LABELS, STAGE_TIPS, TOTAL_STAGES } from "@/lib/schedule";

function Review() {
  const params = useSearchParams();
  const subject = params.get("subject") ?? "";
  const mode = params.get("mode") === "all" ? "all" : "due";
  const [q, setQ] = useState<WrongQuestion | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showPhoto, setShowPhoto] = useState(false);
  const [done, setDone] = useState(0);
  const [error, setError] = useState("");

  const fetchNext = useCallback(
    async (exclude?: string) => {
      const sp = new URLSearchParams();
      if (subject) sp.set("subject", subject);
      if (exclude) sp.set("exclude", exclude);
      if (mode === "all") sp.set("mode", "all");
      const res = await fetch(`/api/review/next?${sp}`);
      if (!res.ok) throw new Error("讀取失敗");
      return (await res.json()) as { question: WrongQuestion | null; due: number };
    },
    [subject, mode],
  );

  const apply = useCallback((p: Promise<{ question: WrongQuestion | null; due: number }>) => {
    return p
      .then((data) => {
        setQ(data.question);
        setRemaining(data.due);
        setShowPhoto(false);
        setError("");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "讀取失敗"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    apply(fetchNext());
  }, [apply, fetchNext]);

  function loadNext(exclude?: string) {
    setLoading(true);
    apply(fetchNext(exclude));
  }

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-bold">
          {mode === "all" ? "自由練習" : "今日複習"}
          {subject && `・${subject}`}
        </h1>
        <span className="text-sm text-slate-500">
          本次已練習 {done} 題・今天還有 {remaining} 題
        </span>
      </div>

      {error && <p className="text-red-600">{error}</p>}

      {!loading && !q && (
        <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center space-y-3">
          <p className="text-4xl">🎉</p>
          <p>{mode === "all" ? "沒有未精熟的錯題了！" : "今天的複習都完成了！"}</p>
          <div className="flex flex-wrap justify-center gap-2">
            {mode !== "all" && (
              <Link
                href={`/review?mode=all${subject ? `&subject=${encodeURIComponent(subject)}` : ""}`}
                className="inline-block px-4 py-2 rounded-xl border border-slate-300"
              >
                想多練：自由練習
              </Link>
            )}
            <Link href="/add" className="inline-block px-4 py-2 rounded-xl bg-blue-600 text-white">
              新增錯題
            </Link>
          </div>
          {mode !== "all" && <p className="text-xs text-slate-400">自由練習會記錄對錯，但不會改變複習排程。</p>}
        </div>
      )}

      {q && (
        <article className={`rounded-2xl bg-white border border-slate-200 p-5 space-y-4 ${loading ? "opacity-50" : ""}`}>
          <Tags q={q} />
          {isDue(q) && stageOf(q) < TOTAL_STAGES && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-sm">
              <b>📅 {STAGE_LABELS[stageOf(q)]}</b>（第 {stageOf(q) + 1}/{TOTAL_STAGES} 次）
              <p className="text-amber-800">{STAGE_TIPS[stageOf(q)]}</p>
            </div>
          )}
          <QuestionBody q={q} showImage={showPhoto} showOptions={false} />
          {!showPhoto && (
            <button onClick={() => setShowPhoto(true)} className="text-sm text-blue-600 underline">
              查看原始照片
            </button>
          )}
          {q.keyConcepts.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-slate-600">💡 提示：相關觀念</summary>
              <ul className="list-disc pl-5 mt-1">
                {q.keyConcepts.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </details>
          )}
          {q.note && <p className="text-sm text-slate-500">備註：{q.note}</p>}
          <p className="text-xs text-slate-400">
            記錄於 {formatDateTime(q.createdAt)}・已複習 {q.reviewCount} 次，答對 {q.correctCount} 次
          </p>
          <AnswerForm
            key={`${q.id}-${q.reviewCount}`}
            q={q}
            onGraded={() => setDone((d) => d + 1)}
            onNext={() => loadNext(q.id)}
          />
          <button
            disabled={loading}
            onClick={() => loadNext(q.id)}
            className="w-full text-sm text-slate-500"
          >
            跳過這題
          </button>
        </article>
      )}
      <p className="text-xs text-slate-400 text-center">連續答對 3 次會自動標為「已精熟」。</p>
    </div>
  );
}

export default function ReviewPage() {
  return (
    <Suspense>
      <Review />
    </Suspense>
  );
}
