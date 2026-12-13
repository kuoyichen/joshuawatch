"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import type { WrongQuestion } from "@/lib/types";
import { QuestionBody, Tags, formatDateTime } from "@/components/QuestionView";

function Review() {
  const params = useSearchParams();
  const subject = params.get("subject") ?? "";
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
      const res = await fetch(`/api/review/next?${sp}`);
      if (!res.ok) throw new Error("讀取失敗");
      return (await res.json()) as { question: WrongQuestion | null; remaining: number };
    },
    [subject],
  );

  const apply = useCallback((p: Promise<{ question: WrongQuestion | null; remaining: number }>) => {
    return p
      .then((data) => {
        setQ(data.question);
        setRemaining(data.remaining);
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

  async function answer(result: "correct" | "wrong") {
    if (!q) return;
    setLoading(true);
    await fetch(`/api/questions/${q.id}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ result }),
    });
    setDone((d) => d + 1);
    loadNext(q.id);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-bold">複習錯題{subject && `・${subject}`}</h1>
        <span className="text-sm text-slate-500">
          本次已練習 {done} 題・待複習 {remaining} 題
        </span>
      </div>

      {error && <p className="text-red-600">{error}</p>}

      {!loading && !q && (
        <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center space-y-3">
          <p className="text-4xl">🎉</p>
          <p>目前沒有需要複習的錯題！</p>
          <Link href="/add" className="inline-block px-4 py-2 rounded-xl bg-blue-600 text-white">
            新增錯題
          </Link>
        </div>
      )}

      {q && (
        <article className={`rounded-2xl bg-white border border-slate-200 p-5 space-y-4 ${loading ? "opacity-50" : ""}`}>
          <Tags q={q} />
          <QuestionBody q={q} showImage={showPhoto} />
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
          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              disabled={loading}
              onClick={() => answer("wrong")}
              className="py-4 rounded-2xl bg-rose-100 text-rose-700 text-lg font-semibold"
            >
              😣 還不會
            </button>
            <button
              disabled={loading}
              onClick={() => answer("correct")}
              className="py-4 rounded-2xl bg-emerald-600 text-white text-lg font-semibold"
            >
              😀 答對了
            </button>
          </div>
          <button
            disabled={loading}
            onClick={() => loadNext(q.id)}
            className="w-full text-sm text-slate-500"
          >
            跳過這題 →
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
