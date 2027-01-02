"use client";

import { useEffect, useState } from "react";
import type { WorkingReview as Review } from "@/lib/recognize";
import type { InkSnapshot } from "@/lib/ink-snapshot";
import { MathText } from "@/components/MathText";
import { apiUrl } from "@/lib/site";

async function fetchReview(id: string, ink: Promise<InkSnapshot>, answer: string, variant?: string): Promise<Review> {
  const { image, figuresMissing } = await ink;
  const form = new FormData();
  form.set("image", image, "working.jpg");
  form.set("answer", answer);
  if (variant) form.set("variant", variant);
  if (figuresMissing) form.set("figuresMissing", "1");
  const res = await fetch(apiUrl(`/api/questions/${id}/working`), { method: "POST", body: form });
  if (!res.ok) throw new Error();
  return res.json();
}

/** AI 看手寫解題過程的結果；沒寫過程或看不懂時什麼都不顯示。 */
export function WorkingReview({
  id,
  ink,
  answer,
  variant,
}: {
  id: string;
  ink: Promise<InkSnapshot>;
  answer: string;
  variant?: string;
}) {
  const [review, setReview] = useState<Review | "loading" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stale = false;
    fetchReview(id, ink, answer, variant).then(
      (r) => !stale && setReview(r),
      () => !stale && setReview("failed"),
    );
    return () => {
      stale = true;
    };
  }, [id, ink, answer, variant, attempt]);

  if (review === "loading") return <p className="text-sm text-slate-500">正在看你寫的解題過程…</p>;
  if (review === "failed") {
    return (
      <p className="text-sm text-slate-500">
        沒有看成你寫的解題過程。
        <button
          type="button"
          onClick={() => {
            setReview("loading");
            setAttempt(attempt + 1);
          }}
          className="text-slate-900 underline"
        >
          再試一次
        </button>
      </p>
    );
  }
  if (review.verdict === "skip") return null;
  return (
    <div className="rounded-xl border border-slate-300 p-3 text-sm leading-relaxed">
      <p className="mb-1 font-semibold">{review.verdict === "ok" ? "你的解題過程沒有問題" : "你的解題過程"}</p>
      <p className="whitespace-pre-wrap"><MathText text={review.feedback} /></p>
    </div>
  );
}
