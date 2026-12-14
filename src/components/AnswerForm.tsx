"use client";

import Link from "next/link";
import { useState } from "react";
import type { WrongQuestion } from "@/lib/types";
import { hasAnswer, isChoiceCorrect, normalizeAnswer, withReview } from "@/lib/review-logic";
import { MathText } from "@/components/MathText";

export function isMulti(q: WrongQuestion) {
  return q.multipleAnswers ?? /多選/.test(q.questionText);
}

interface Result {
  correct: boolean;
  feedback: string;
  question: WrongQuestion;
}

/** 作答區：選擇題勾選選項，非選擇題填寫答案；提交後顯示批改結果與解析。 */
export function AnswerForm({
  q,
  onGraded,
  onNext,
}: {
  q: WrongQuestion;
  onGraded?: (updated: WrongQuestion) => void;
  onNext: () => void;
}) {
  const multi = isMulti(q);
  const [selected, setSelected] = useState<number[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);

  function toggle(i: number) {
    if (result) return;
    setSelected((s) =>
      multi ? (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]) : s.includes(i) ? [] : [i],
    );
  }

  async function submit() {
    setBusy(true);
    setError("");

    // 已經有標準答案、而且可以直接比對時（選擇題、或填的答案和標準答案一字不差），
    // 先在手機上立刻顯示結果，紀錄在背景存到伺服器
    let instant: boolean | null = null;
    if (hasAnswer(q)) {
      if (q.options.length) instant = isChoiceCorrect(q, selected);
      else if (normalizeAnswer(text) === normalizeAnswer(q.answerText ?? "")) instant = true;
    }
    if (instant !== null) {
      const local = withReview(q, instant);
      setResult({ correct: instant, feedback: "", question: local });
      onGraded?.(local);
    }

    try {
      const res = await fetch(`/api/questions/${q.id}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(q.options.length ? { selected } : { text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "批改失敗");
      setResult(data);
      onGraded?.(data.question);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "批改失敗";
      setError(instant !== null ? `作答紀錄沒有存到（${msg}），請稍後再試一次` : msg);
    } finally {
      setBusy(false);
    }
  }

  const graded = result?.question;
  const correctSet = new Set(graded?.correctOptions ?? []);
  const canSubmit = q.options.length ? selected.length > 0 : text.trim().length > 0;

  return (
    <div className="space-y-3">
      {q.options.length > 0 ? (
        <>
          <p className="text-sm text-slate-500">{multi ? "多選題：勾選所有正確的選項" : "單選題：選一個答案"}</p>
          <ul className="space-y-2">
            {q.options.map((o, i) => {
              const picked = selected.includes(i);
              let style = picked ? "border-slate-900 bg-slate-50" : "border-slate-200 bg-slate-50";
              if (result) {
                if (correctSet.has(i)) style = "border-emerald-500 bg-emerald-50";
                else if (picked) style = "border-rose-400 bg-rose-50";
                else style = "border-slate-200 bg-slate-50 opacity-70";
              }
              return (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => toggle(i)}
                    disabled={!!result || busy}
                    className={`w-full flex items-start gap-3 text-left px-3 py-3 rounded-xl border ${style}`}
                  >
                    <span
                      className={`mt-0.5 shrink-0 w-5 h-5 border flex items-center justify-center text-xs ${multi ? "rounded" : "rounded-full"} ${picked ? "bg-slate-900 border-blue-600 text-white" : "border-slate-400"}`}
                    >
                      {picked ? "" : ""}
                    </span>
                    <span className="flex-1"><MathText text={o} /></span>
                    {result && correctSet.has(i) && <span className="text-emerald-600"></span>}
                    {result && picked && !correctSet.has(i) && <span className="text-rose-500"></span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <label className="block text-sm">
          你的答案
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={!!result || busy}
            rows={2}
            placeholder="在這裡輸入答案"
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-base bg-white"
          />
        </label>
      )}

      {error && <p className="text-rose-600 text-sm">{error}</p>}

      {!result ? (
        <button
          onClick={submit}
          disabled={!canSubmit || busy}
          className="w-full py-3.5 rounded-xl bg-slate-900 text-white font-medium disabled:opacity-50"
        >
          {busy ? "批改中…" : "提交答案"}
        </button>
      ) : (
        <div className="space-y-3">
          <div
            className={`rounded-xl p-4 text-center text-xl font-bold ${result.correct ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}
          >
            {result.correct ? "答對了！" : "答錯了"}
          </div>
          {result.feedback && <p className="text-sm text-slate-600">{result.feedback}</p>}
          {graded?.answerText && (
            <p>
              <span className="font-semibold">正確答案：</span>
              <MathText text={graded.answerText} />
            </p>
          )}
          {graded?.explanation && (
            <div className="rounded-xl bg-slate-50 p-3 text-sm leading-relaxed whitespace-pre-wrap">
              <p className="font-semibold mb-1">解析</p>
              <MathText text={graded.explanation} />
            </div>
          )}
          <button onClick={onNext} className="w-full py-3.5 rounded-xl bg-slate-900 text-white font-medium">
            下一題 →
          </button>
          <Link href={`/questions/${q.id}`} className="block text-center text-xs text-slate-400 underline">
            答案有誤？到詳細頁修改
          </Link>
        </div>
      )}
    </div>
  );
}
