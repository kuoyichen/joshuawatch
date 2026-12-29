"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { WrongQuestion } from "@/lib/types";
import { MathText } from "@/components/MathText";
import { Explanation } from "@/components/Explanation";
import { optionText, questionDisplayText } from "@/components/QuestionFigures";
import { labeledOption } from "@/lib/options";
import {
  type AiReport,
  type SessionEntry,
  loadCachedReport,
  saveCachedReport,
  sessionSignature,
} from "@/lib/review-session";
import { apiUrl, questionHref } from "@/lib/site";
import { variantQuestion } from "@/lib/variant";

function correctAnswer(q: WrongQuestion) {
  if (q.options.length && q.correctOptions?.length) {
    return q.correctOptions.map((i) => optionText(labeledOption(q.options[i] ?? "", i), true)).join("　");
  }
  return q.answerText ?? "";
}

/**
 * 每日複習成果報告：
 * - 上方：今天答對幾題
 * - 答錯的題目：你的答案 vs 正確答案，加上 AI 推測的錯誤觀念與正確觀念提醒
 * - 答對的題目：把用到的觀念再講一次，並補一句延伸，加固記憶
 */
export function DailyReport({ entries, questions }: { entries: SessionEntry[]; questions: WrongQuestion[] }) {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const rows = entries
    .map((e) => {
      const q = byId.get(e.id);
      // 做的是類似題時，題目和答案都顯示類似題的
      return { e, q: (e.variant && q && variantQuestion(q, e.variant)) || q };
    })
    .filter((r): r is { e: SessionEntry; q: WrongQuestion } => !!r.q);
  const wrong = rows.filter((r) => !r.e.correct);
  const right = rows.filter((r) => r.e.correct);
  const signature = sessionSignature(rows.map((r) => r.e));

  const [ai, setAi] = useState<{ signature: string; report: AiReport | null; error: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const current = ai?.signature === signature ? ai : null;

  useEffect(() => {
    if (!signature) return;
    let cancelled = false;
    // 同一份作答結果已經產生過報告就直接用，不用再請 AI 寫一次
    const cached = loadCachedReport(signature);
    const request = cached
      ? Promise.resolve(cached)
      : fetch(apiUrl("/api/report"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: rows.map((r) => ({ id: r.e.id, correct: r.e.correct, answer: r.e.answer, variant: r.e.variant })) }),
        }).then(async (res) => {
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "產生報告失敗");
          saveCachedReport(signature, data.report);
          return data.report as AiReport;
        });
    request
      .then((report) => {
        if (!cancelled) setAi({ signature, report, error: "" });
      })
      .catch((e: Error) => {
        if (!cancelled) setAi({ signature, report: null, error: e.message });
      });
    return () => {
      cancelled = true;
    };
    // rows 由 signature 決定，不需要另外列入
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, retry]);

  if (rows.length === 0) return null;
  const report = current?.report ?? null;
  const loading = !current;
  const fixById = new Map((report?.toFix ?? []).map((f) => [f.id, f]));
  const pct = Math.round((right.length / rows.length) * 100);

  // AI 報告還沒好之前，先用題目本身的觀念當作要加固的內容
  const fallbackConcepts = [...new Set(right.flatMap((r) => r.q.keyConcepts))];

  return (
    <section className="space-y-8 text-left">
      <header className="space-y-3">
        <p className="text-sm text-slate-400">今日成果報告</p>
        <p className="text-3xl font-semibold tracking-tight">
          答對 {right.length}
          <span className="text-slate-300"> / {rows.length}</span>
        </p>
        <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden flex">
          <div className="bg-emerald-500" style={{ width: `${pct}%` }} />
          <div className="bg-rose-400" style={{ width: `${100 - pct}%` }} />
        </div>
        {report ? (
          <p className="text-sm leading-relaxed text-slate-600"><MathText text={report.overview} /></p>
        ) : loading ? (
          <p className="text-sm text-slate-400 animate-pulse">正在整理今天的觀念重點…</p>
        ) : (
          <p className="text-sm text-slate-500">
            觀念整理沒有產生成功（{current?.error}）。
            <button onClick={() => { setAi(null); setRetry((n) => n + 1); }} className="underline ml-1">重試</button>
          </p>
        )}
      </header>

      {wrong.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-xs text-slate-400">再提醒一次・答錯的觀念（{wrong.length}）</h2>
          <ul className="space-y-6">
            {wrong.map(({ e, q }) => {
              const fix = fixById.get(q.id);
              return (
                <li key={q.id} className="space-y-2 border-l-2 border-rose-400 pl-3">
                  <p className="text-xs text-slate-400">{[q.subject, q.topic].filter(Boolean).join(" · ")}</p>
                  <p className="text-[15px] leading-relaxed line-clamp-3"><MathText text={questionDisplayText(q)} /></p>
                  <div className="text-sm space-y-0.5">
                    {e.answer && (
                      <p><span className="text-slate-400">你的答案　</span><span className="text-rose-600"><MathText text={e.answer} /></span></p>
                    )}
                    {correctAnswer(q) && (
                      <p><span className="text-slate-400">正確答案　</span><span className="text-emerald-700"><MathText text={correctAnswer(q)} /></span></p>
                    )}
                  </div>
                  {fix ? (
                    <div className="rounded-xl bg-slate-50 p-3 text-sm leading-relaxed space-y-1.5">
                      <p><span className="font-semibold">可能卡住的地方：</span><MathText text={fix.misconception} /></p>
                      <p><span className="font-semibold">正確觀念：</span><MathText text={fix.keyPoint} /></p>
                      <p className="text-slate-500"><span className="font-semibold text-slate-700">下次這樣做：</span><MathText text={fix.tip} /></p>
                    </div>
                  ) : (
                    q.keyConcepts.length > 0 && (
                      <p className="text-sm text-slate-500">相關觀念：{q.keyConcepts.join("、")}</p>
                    )
                  )}
                  {q.explanation && (
                    <details className="text-sm">
                      <summary className="cursor-pointer text-slate-500">看解析</summary>
                      <div className="mt-1 leading-relaxed text-slate-700"><Explanation q={q} /></div>
                    </details>
                  )}
                  <p className="text-xs text-slate-400">{e.variant ? "這是類似題，明天會再練一次。" : "明天會再出一次這題。"}</p>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {right.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-xs text-slate-400">加固一下・已答對的觀念（{right.length} 題）</h2>
          {report && report.toReinforce.length > 0 ? (
            <ul className="space-y-4">
              {report.toReinforce.map((c) => (
                <li key={c.concept} className="border-l-2 border-emerald-500 pl-3 text-sm leading-relaxed space-y-0.5">
                  <p className="font-semibold"><MathText text={c.concept} /></p>
                  <p><MathText text={c.point} /></p>
                  <p className="text-slate-500"><MathText text={c.extension} /></p>
                </li>
              ))}
            </ul>
          ) : (
            fallbackConcepts.length > 0 && (
              <ul className="border-l-2 border-emerald-500 pl-3 text-sm space-y-1">
                {fallbackConcepts.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            )
          )}
          <ul className="text-xs text-slate-400 space-y-1">
            {right.map(({ q }) => (
              <li key={q.id}>
                <Link href={questionHref(q.id)} className="line-clamp-1">
                  ✓ <MathText text={questionDisplayText(q)} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
