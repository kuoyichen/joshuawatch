"use client";

import Link from "next/link";
import { useState } from "react";
import type { WrongQuestion } from "@/lib/types";
import { hasAnswer, isChoiceCorrect, normalizeAnswer, withReview } from "@/lib/review-logic";
import { MathText } from "@/components/MathText";
import { OptionFigures, optionText, useSplitFigures } from "@/components/QuestionFigures";
import { labeledOption } from "@/lib/options";
import { Explanation } from "@/components/Explanation";
import { apiUrl, questionHref } from "@/lib/site";
import { loadDraft, saveDraft } from "@/lib/draft";
import type { InkSnapshot } from "@/lib/ink-snapshot";
import { WorkingReview } from "@/components/WorkingReview";

export function isMulti(q: WrongQuestion) {
  return q.multipleAnswers ?? /多選/.test(q.questionText);
}

interface Result {
  correct: boolean;
  feedback: string;
  question: WrongQuestion;
  /** 沒有作答，按「觀念會了，直接算答對」記下的結果。 */
  selfMarked?: boolean;
}

/** 作答區：選擇題勾選選項，非選擇題填寫答案；提交後顯示批改結果與解析。也可以不作答，直接算答對。 */
export function AnswerForm({
  q: original,
  variant,
  onGraded,
  onAnswered,
  onNext,
  draftKey,
  getInk,
}: {
  q: WrongQuestion;
  /** 改做類似題時，換成一般題目格式的類似題；作答結果仍記在原題 q 上。 */
  variant?: WrongQuestion | null;
  onGraded?: (updated: WrongQuestion) => void;
  /** 批改結果出來時呼叫（answer 是學生作答的文字，給成果報告用）。 */
  onAnswered?: (correct: boolean, answer: string) => void;
  onNext: () => void;
  /** 還沒交出的答案用這個名字暫存。 */
  draftKey: string;
  /** 目前的手寫筆跡；沒有寫就是 null。 */
  getInk: () => Promise<InkSnapshot> | null;
}) {
  const q = variant ?? original;
  const multi = isMulti(q);
  const [selected, setSelected] = useState<number[]>(() => loadDraft(draftKey)?.selected ?? []);
  const [text, setText] = useState(() => loadDraft(draftKey)?.text ?? "");
  // 提交後請 AI 看手寫的解題過程
  const [working, setWorking] = useState<{ ink: Promise<InkSnapshot>; answer: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  // 選項自己的圖（例如每個選項各一張座標圖）縮小附在該選項旁邊
  const { byOption, optionHasFigure } = useSplitFigures(q);
  const shownOption = (i: number) => optionText(labeledOption(q.options[i], i), optionHasFigure[i]);

  function toggle(i: number) {
    if (result) return;
    const rest = selected.filter((x) => x !== i);
    const next = selected.includes(i) ? rest : multi ? [...rest, i] : [i];
    setSelected(next);
    saveDraft(draftKey, { selected: next });
  }

  async function submit() {
    const ink = getInk(); // 顯示結果後版面會變，先把筆跡和題目的位置記下來
    setBusy(true);
    setError("");

    // 已經有標準答案、而且可以直接比對時（選擇題、或填的答案和標準答案一字不差），
    // 先在手機上立刻顯示結果，紀錄在背景存到伺服器
    const answer = q.options.length
      ? q.options
          .map((_, i) => i)
          .filter((i) => selected.includes(i))
          .map(shownOption)
          .join("　")
      : text.trim();
    let instant: boolean | null = null;
    if (hasAnswer(q)) {
      if (q.options.length) instant = isChoiceCorrect(q, selected);
      else if (normalizeAnswer(text) === normalizeAnswer(q.answerText ?? "")) instant = true;
    }
    if (instant !== null) {
      const local = withReview(original, instant);
      setResult({ correct: instant, feedback: "", question: local });
      onGraded?.(local);
      onAnswered?.(instant, answer);
    }

    try {
      const res = await fetch(apiUrl(`/api/questions/${q.id}/answer`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(q.options.length ? { selected } : { text }),
          ...(variant && { variant: original.variant?.createdAt }),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "批改失敗");
      setResult(data);
      onGraded?.(data.question);
      if (data.correct !== instant) onAnswered?.(data.correct, answer);
      if (ink) setWorking({ ink, answer });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "批改失敗";
      setError(instant !== null ? `作答紀錄沒有存到（${msg}），請稍後再試一次` : msg);
    } finally {
      setBusy(false);
    }
  }

  /** 觀念已經會了、不想花時間算完：不用作答，直接記為答對，並顯示答案和解析供核對。 */
  async function markCorrect() {
    const picked = selected;
    const local = withReview(original, true);
    setBusy(true);
    setError("");
    setSelected(q.correctOptions ?? []); // 正確選項用「答對」的綠框顯示
    setResult({ correct: true, feedback: "", question: local, selfMarked: true });
    onGraded?.(local);
    try {
      const res = await fetch(apiUrl(`/api/questions/${q.id}/review`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ result: "correct", ...(variant && { variant: original.variant?.createdAt }) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "儲存失敗");
      setSelected((variant ?? (data.question as WrongQuestion)).correctOptions ?? []);
      setResult({ correct: true, feedback: "", question: data.question, selfMarked: true });
      onGraded?.(data.question);
      onAnswered?.(true, "觀念會了，直接算答對（沒有作答）");
    } catch (e) {
      // 沒存到就還原成未作答，讓學生可以再按一次
      setSelected(picked);
      setResult(null);
      onGraded?.(original);
      setError(`沒有存到（${e instanceof Error ? e.message : "儲存失敗"}），請再按一次`);
    } finally {
      setBusy(false);
    }
  }

  const graded = result ? (variant ?? result.question) : undefined;
  const correctSet = new Set(graded?.correctOptions ?? []);
  const canSubmit = q.options.length ? selected.length > 0 : text.trim().length > 0;

  return (
    <div className="space-y-3">
      {q.options.length > 0 ? (
        <>
          <p className="text-sm text-slate-500">{multi ? "多選題：勾選所有正確的選項" : "單選題：選一個答案"}</p>
          <ul className="space-y-2">
            {q.options.map((_, i) => {
              const picked = selected.includes(i);
              const isCorrect = correctSet.has(i);
              // 批改後四種狀態：答對（有選且正確）、選錯（有選但錯）、漏選（沒選但正確）、其他
              const state = !result ? null : picked ? (isCorrect ? "hit" : "wrong") : isCorrect ? "missed" : "none";
              let style = picked ? "border-slate-900 bg-slate-50" : "border-slate-200 bg-slate-50";
              let boxStyle = picked ? "bg-slate-900 border-slate-900 text-white" : "border-slate-300 bg-white";
              let icon: "check" | "cross" | null = picked ? "check" : null;
              if (state === "hit") {
                style = "border-emerald-600 bg-emerald-50";
                boxStyle = "bg-emerald-600 border-emerald-600 text-white";
              } else if (state === "wrong") {
                style = "border-rose-600 bg-rose-50";
                boxStyle = "bg-rose-600 border-rose-600 text-white";
                icon = "cross";
              } else if (state === "missed") {
                style = "border-dashed border-amber-500 bg-amber-50";
                boxStyle = "border-amber-500 bg-white";
              } else if (state === "none") {
                style = "border-slate-200 bg-white text-slate-400";
              }
              return (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => toggle(i)}
                    disabled={!!result || busy}
                    className={`w-full flex items-start gap-3 text-left px-3 py-3 rounded-xl border-2 ${style}`}
                  >
                    <span
                      className={`mt-0.5 shrink-0 w-5 h-5 border-[1.5px] flex items-center justify-center ${multi ? "rounded" : "rounded-full"} ${boxStyle}`}
                    >
                      {icon && (
                        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          {icon === "check" ? <path d="M3.5 8.5l3 3 6-7" /> : <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />}
                        </svg>
                      )}
                    </span>
                    {byOption[i]?.length ? (
                      <span className="flex-1 flex items-start gap-3 min-w-0">
                        <span className="shrink-0"><MathText text={shownOption(i)} /></span>
                        <OptionFigures q={q} figures={byOption[i]} />
                      </span>
                    ) : (
                      <span className="flex-1"><MathText text={shownOption(i)} /></span>
                    )}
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
            onChange={(e) => {
              setText(e.target.value);
              saveDraft(draftKey, { text: e.target.value });
            }}
            disabled={!!result || busy}
            rows={2}
            placeholder="在這裡輸入答案"
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-base bg-white"
          />
        </label>
      )}

      {error && <p className="text-rose-600 text-sm">{error}</p>}

      {!result ? (
        <div className="space-y-2">
          <button
            onClick={submit}
            disabled={!canSubmit || busy}
            className="w-full py-3.5 rounded-xl bg-slate-900 text-white font-medium disabled:opacity-50"
          >
            {busy ? "批改中…" : "提交答案"}
          </button>
          <button
            type="button"
            onClick={markCorrect}
            disabled={busy}
            className="w-full py-3 rounded-xl border border-slate-300 disabled:opacity-50"
          >
            觀念會了，直接算答對
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div
            className={`rounded-xl p-4 text-center text-xl font-bold ${result.correct ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}
          >
            {result.selfMarked ? "已算答對" : result.correct ? "答對了！" : "答錯了"}
          </div>
          {result.feedback && <p className="text-sm text-slate-600">{result.feedback}</p>}
          {q.options.length > 0 && correctSet.size > 0 ? (
            <p>
              <span className="font-semibold">正確答案：</span>
              <MathText
                text={q.options
                  .map((_, i) => i)
                  .filter((i) => correctSet.has(i))
                  .map(shownOption)
                  .join("　")}
              />
            </p>
          ) : (
            graded?.answerText && (
              <p>
                <span className="font-semibold">正確答案：</span>
                <MathText text={graded.answerText} />
              </p>
            )
          )}
          {working && (
            <WorkingReview id={q.id} ink={working.ink} answer={working.answer} variant={variant ? original.variant?.createdAt : undefined} />
          )}
          {graded?.explanation && (
            <div className="rounded-xl bg-slate-50 p-3 text-sm leading-relaxed">
              <p className="font-semibold mb-1">解析</p>
              <Explanation q={graded} />
            </div>
          )}
          <button onClick={onNext} className="w-full py-3.5 rounded-xl bg-slate-900 text-white font-medium">
            下一題 →
          </button>
          {!variant && (
            <Link href={questionHref(q.id)} className="block text-center text-xs text-slate-400 underline">
              答案有誤？到詳細頁修改
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
