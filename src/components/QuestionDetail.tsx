"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { WrongQuestion } from "@/lib/types";
import { useCachedQuestion, removeCachedQuestion, upsertCachedQuestion } from "@/lib/question-cache";
import { QuestionBody, Tags, formatDateTime } from "@/components/QuestionView";
import { isMulti } from "@/components/AnswerForm";
import { useProjects } from "@/lib/project-cache";
import { nextReviewAt, stageOf, STAGE_LABELS, TOTAL_STAGES } from "@/lib/schedule";
import { hasMath, MathText } from "@/components/MathText";
import { EditableFigures, imageSrc, useQuestionFigures } from "@/components/QuestionFigures";
import { splitFigures, type Box } from "@/lib/figures";
import { Explanation, explanationPhotoSrc } from "@/components/Explanation";
import { ExplanationPhoto } from "@/components/ExplanationPhoto";
import { hasAnswer } from "@/lib/review-logic";
import { labeledOption } from "@/lib/options";
import { apiUrl } from "@/lib/site";

const hiddenIndexes = (figures?: { hidden?: boolean }[]) =>
  (figures ?? []).flatMap((f, i) => (f.hidden ? [i] : []));

/** 修改頁裡題目本身（option = -1）或某個選項的圖，可以重新框選或刪掉。 */
function EditQuestionFigures({
  q,
  option,
  hidden,
  onChange,
  boxes,
  onRecrop,
}: {
  q: WrongQuestion;
  option: number;
  hidden: number[];
  onChange: (hidden: number[]) => void;
  boxes: Record<number, Box>;
  onRecrop: (boxes: Record<number, Box>) => void;
}) {
  const figures = useQuestionFigures(q) ?? [];
  const { main, byOption } = splitFigures(q.options, figures);
  const list = (option < 0 ? main : byOption[option]).map((f) => ({ ...f, index: figures.indexOf(f) }));
  if (!list.length) return null;
  const edit = (
    <EditableFigures
      src={imageSrc(q)}
      figures={list}
      hidden={hidden}
      onChange={onChange}
      boxes={boxes}
      onRecrop={onRecrop}
      small={option >= 0}
    />
  );
  if (option >= 0) return edit;
  return (
    <div>
      題目的圖（點圖重新框選，按 ✕ 刪掉，儲存後生效）
      {edit}
    </div>
  );
}

const TYPES = ["選擇題", "填充題", "計算題", "是非題", "簡答題", "申論題", "配合題", "其他"];

/** 題目詳細頁的內容（Vercel 版和 GitHub Pages 備用版共用）。 */
export function QuestionDetail({ id }: { id: string }) {
  const router = useRouter();
  const cached = useCachedQuestion(id);
  const [fetched, setQ] = useState<WrongQuestion | null>(null);
  // 先顯示快取裡的這題，伺服器回來後換成最新的
  const q = fetched ?? cached ?? null;
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    subject: "",
    topic: "",
    questionType: "",
    questionText: "",
    note: "",
    answerText: "",
    explanation: "",
    options: [] as string[],
    correctOptions: [] as number[],
    multipleAnswers: false,
    // 刪掉的圖（在 figures 裡的索引）
    hiddenFigures: [] as number[],
    hiddenExplanationFigures: [] as number[],
    // 重新框選的圖（figures 裡的索引 → 新範圍）
    figureBoxes: {} as Record<number, Box>,
    explanationFigureBoxes: {} as Record<number, Box>,
  });
  const projects = useProjects();
  const [solving, setSolving] = useState(false);
  const [error, setError] = useState("");
  const [showAnswer, setShowAnswer] = useState(false);
  const [explaining, setExplaining] = useState(false);
  const [explainError, setExplainError] = useState("");
  // 拍的詳解上寫的正確選項，和目前存的不一樣時提醒使用者
  const [photoCorrect, setPhotoCorrect] = useState<number[]>([]);

  useEffect(() => {
    fetch(apiUrl(`/api/questions/${id}`))
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("找不到這題"))))
      .then((d) => {
        setQ(d.question);
        upsertCachedQuestion(d.question);
      })
      .catch((e) => setError(e.message));
  }, [id]);

  function startEdit() {
    if (!q) return;
    const multi = isMulti(q);
    const correct = q.correctOptions ?? [];
    setForm({
      subject: q.subject,
      topic: q.topic,
      questionType: q.questionType,
      questionText: q.questionText,
      note: q.note,
      answerText: q.answerText ?? "",
      explanation: q.explanation ?? "",
      options: q.options,
      // 單選題卻存了兩個以上的答案（以前改答案時舊的沒取消），請使用者重新選一個
      correctOptions: !multi && correct.length > 1 ? [] : correct,
      multipleAnswers: multi,
      hiddenFigures: hiddenIndexes(q.figures),
      hiddenExplanationFigures: hiddenIndexes(q.explanationPhoto?.figures),
      figureBoxes: {},
      explanationFigureBoxes: {},
    });
    setEditing(true);
  }

  async function patch(body: Record<string, unknown>) {
    const res = await fetch(apiUrl(`/api/questions/${id}`), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) return setError("儲存失敗");
    const updated = (await res.json()).question;
    setQ(updated);
    upsertCachedQuestion(updated);
    setEditing(false);
    // 答案改過、詳解還是舊的：直接展開，讓「重新生成詳解」看得到
    if (updated.explanationStale) setShowAnswer(true);
  }

  async function solve() {
    setSolving(true);
    setError("");
    const res = await fetch(apiUrl(`/api/questions/${id}/solve`), { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setSolving(false);
    if (!res.ok) return setError(data.error || "解題失敗");
    setQ(data.question);
    upsertCachedQuestion(data.question);
  }

  /** 選擇題的標準答案文字，由正確選項組成。 */
  const answerTextOf = (options: string[], correct: number[]) =>
    [...correct].sort((a, b) => a - b).map((i) => options[i].trim()).join("、");

  function onPhotoExplained(updated: WrongQuestion, correctOptions: number[]) {
    setQ(updated);
    upsertCachedQuestion(updated);
    setForm((f) => ({
      ...f,
      explanation: updated.explanation ?? "",
      hiddenExplanationFigures: hiddenIndexes(updated.explanationPhoto?.figures),
      explanationFigureBoxes: {},
    }));
    setPhotoCorrect(correctOptions);
    setExplainError("");
    setShowAnswer(true);
  }

  function applyPhotoAnswer() {
    const multipleAnswers = photoCorrect.length > 1 || (editing ? form.multipleAnswers : isMulti(q!));
    if (editing) setForm({ ...form, correctOptions: photoCorrect, multipleAnswers });
    else patch({ correctOptions: photoCorrect, multipleAnswers, answerText: answerTextOf(q!.options, photoCorrect) });
  }

  async function explain() {
    if (q?.explanationPhoto && !confirm("要用 AI 重新生成的詳解，換掉你拍的詳解嗎？")) return;
    setExplaining(true);
    setExplainError("");
    try {
      const res = await fetch(apiUrl(`/api/questions/${id}/explain`), { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "重新生成詳解失敗");
      setQ(data.question);
      upsertCachedQuestion(data.question);
      setPhotoCorrect([]);
    } catch (e) {
      setExplainError(e instanceof Error ? e.message : "重新生成詳解失敗");
    } finally {
      setExplaining(false);
    }
  }

  async function remove() {
    if (!confirm("確定要刪除這題錯題嗎？")) return;
    const res = await fetch(apiUrl(`/api/questions/${id}`), { method: "DELETE" });
    if (!res.ok) return setError("刪除失敗");
    removeCachedQuestion(id);
    router.push("/questions");
  }

  if (error) return <p className="text-rose-600">{error}</p>;
  if (!q) return <p className="text-slate-500">載入中…</p>;

  // 原本有答案的選擇題不能存成沒有答案，否則系統會重新解題、蓋掉改正過的答案
  const missingCorrect =
    q.options.length > 0 && (q.correctOptions?.length ?? 0) > 0 && form.correctOptions.length === 0;
  // 選項不能清成空白（原本就空白的除外，例如選項只有圖）
  const blankOption = form.options.some((o, i) => !o.trim() && !!q.options[i]?.trim());

  const currentCorrect = editing ? form.correctOptions : (q.correctOptions ?? []);
  const photoDiffers =
    photoCorrect.length > 0 &&
    (photoCorrect.length !== currentCorrect.length || photoCorrect.some((i) => !currentCorrect.includes(i)));
  const photoAnswerNotice = photoDiffers && (
    <div className="mt-3 space-y-2">
      <p>
        你拍的詳解寫的答案是 <MathText text={photoCorrect.map((i) => labeledOption(q.options[i], i)).join("、")} />
        ，和目前的正確答案不一樣。
      </p>
      <button
        type="button"
        onClick={applyPhotoAnswer}
        className="w-full rounded-xl border border-slate-300 bg-white py-2"
      >
        把正確答案改成詳解上的
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      <button onClick={() => router.back()} className="text-sm text-slate-900">
        ← 返回
      </button>

      {!editing ? (
        <article className="space-y-5 pt-2">
          <Tags q={q} />
          <QuestionBody q={q} />
          {q.keyConcepts.length > 0 && (
            <p className="text-sm text-slate-600">相關觀念：{q.keyConcepts.join("、")}</p>
          )}
          {q.note && <p className="text-sm text-slate-600">備註：{q.note}</p>}
          <label className="flex items-center justify-between gap-3 border-y border-slate-100 py-2.5 text-sm">
            <span className="text-slate-500">專案</span>
            <select
              value={q.projectId ?? ""}
              onChange={(e) => patch({ projectId: e.target.value || null })}
              className="bg-transparent text-right text-slate-900"
            >
              <option value="">未分類</option>
              {projects?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          {q.answerText || q.correctOptions?.length ? (
            <details
              open={showAnswer}
              onToggle={(e) => setShowAnswer(e.currentTarget.open)}
              className="rounded-xl bg-slate-50 p-3 text-sm"
            >
              <summary className="cursor-pointer font-semibold">查看正確答案與解析</summary>
              <p className="mt-2">
                <span className="font-semibold">正確答案：</span>
                <MathText text={q.answerText || q.correctOptions?.map((i) => q.options[i]).join("、")} />
              </p>
              {q.explanation && (
                <div className="mt-2 leading-relaxed">
                  <Explanation q={q} />
                </div>
              )}
              {photoAnswerNotice}
              {q.explanationStale && !explaining && (
                <p className="mt-3 text-slate-500">答案已經改過，上面的詳解還是依照舊答案寫的。</p>
              )}
              {explainError && <p className="mt-3 text-rose-600">{explainError}</p>}
              <button
                onClick={explain}
                disabled={explaining}
                className="mt-3 w-full rounded-xl border border-slate-300 bg-white py-2 disabled:opacity-50"
              >
                {explaining ? "詳解生成中…" : q.explanation ? "重新生成詳解" : "生成詳解"}
              </button>
              {hasAnswer(q) && <ExplanationPhoto q={q} disabled={explaining} onDone={onPhotoExplained} />}
            </details>
          ) : (
            <button onClick={solve} disabled={solving} className="text-sm text-slate-900 underline">
              {solving ? "解題中…" : "產生正確答案與解析"}
            </button>
          )}
          <div className="text-xs text-slate-400 space-y-0.5">
            <p>提交時間：{formatDateTime(q.createdAt)}</p>
            <p>
              複習進度：
              {STAGE_LABELS.map((l, i) => (
                <span key={l} className={i < stageOf(q) ? "text-emerald-600" : ""}>
                  {i < stageOf(q) ? "●" : "○"}
                </span>
              ))}
              {stageOf(q) >= TOTAL_STAGES
                ? "　已完成全部複習"
                : `　下次：${STAGE_LABELS[stageOf(q)]}（${formatDateTime(new Date(nextReviewAt(q)!).toISOString()).slice(0, 10)}）`}
            </p>
            <p>
              已複習 {q.reviewCount} 次・答對 {q.correctCount} 次
              {q.lastReviewedAt && `・上次複習 ${formatDateTime(q.lastReviewedAt)}`}
            </p>
          </div>
        </article>
      ) : (
        <div className="space-y-4 text-sm pt-2">
          {(["subject", "topic"] as const).map((k) => (
            <label key={k} className="block">
              {k === "subject" ? "科目" : "單元"}
              <input
                value={form[k]}
                onChange={(e) => setForm({ ...form, [k]: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
          ))}
          <label className="block">
            題型
            <select
              value={form.questionType}
              onChange={(e) => setForm({ ...form, questionType: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
            >
              {TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="block">
            題目
            <textarea
              value={form.questionText}
              onChange={(e) => setForm({ ...form, questionText: e.target.value })}
              rows={6}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
          <EditQuestionFigures
            q={q}
            option={-1}
            hidden={form.hiddenFigures}
            onChange={(hiddenFigures) => setForm({ ...form, hiddenFigures })}
            boxes={form.figureBoxes}
            onRecrop={(figureBoxes) => setForm({ ...form, figureBoxes })}
          />
          {q.options.length > 0 ? (
            <fieldset className="block">
              <legend>選項（點左邊選正確答案，文字可直接修改）</legend>
              <label className="flex items-center gap-2 text-xs text-slate-500 my-1">
                <input
                  type="checkbox"
                  checked={form.multipleAnswers}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      multipleAnswers: e.target.checked,
                      correctOptions:
                        !e.target.checked && form.correctOptions.length > 1 ? [] : form.correctOptions,
                    })
                  }
                />
                多選題
              </label>
              {form.options.map((o, i) => (
                <div key={i} className="flex items-start gap-2 py-1">
                  <input
                    type={form.multipleAnswers ? "checkbox" : "radio"}
                    className="mt-3"
                    aria-label={`選項 ${i + 1} 是正確答案`}
                    checked={form.correctOptions.includes(i)}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        // 單選題選了新的答案，舊的就自動取消
                        correctOptions: !form.multipleAnswers
                          ? [i]
                          : e.target.checked
                            ? [...form.correctOptions, i]
                            : form.correctOptions.filter((x) => x !== i),
                      })
                    }
                  />
                  <div className="min-w-0 flex-1">
                    <textarea
                      value={o}
                      rows={1}
                      aria-label={`選項 ${i + 1} 的文字`}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          // 選項只有一段文字，換行一律當成空白
                          options: form.options.map((x, j) => (j === i ? e.target.value.replace(/\n/g, " ") : x)),
                        })
                      }
                      className="block field-sizing-content w-full resize-none rounded-lg border border-slate-300 px-3 py-2"
                    />
                    {hasMath(o) && (
                      <p className="mt-1 px-3 text-slate-500">
                        <MathText text={o} />
                      </p>
                    )}
                    <EditQuestionFigures
                      q={q}
                      option={i}
                      hidden={form.hiddenFigures}
                      onChange={(hiddenFigures) => setForm({ ...form, hiddenFigures })}
                      boxes={form.figureBoxes}
                      onRecrop={(figureBoxes) => setForm({ ...form, figureBoxes })}
                    />
                  </div>
                </div>
              ))}
              {missingCorrect && <p className="text-xs text-rose-600">請選擇正確選項</p>}
              {blankOption && <p className="text-xs text-rose-600">選項文字不能空白</p>}
            </fieldset>
          ) : (
            <label className="block">
              正確答案
              <input
                value={form.answerText}
                onChange={(e) => setForm({ ...form, answerText: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
          )}
          <label className="block">
            解析
            <textarea
              value={form.explanation}
              onChange={(e) => setForm({ ...form, explanation: e.target.value })}
              rows={4}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
          {q.explanationPhoto && q.explanationPhoto.figures.length > 0 && (
            <div>
              詳解的圖（點圖重新框選，按 ✕ 刪掉，儲存後生效）
              <EditableFigures
                src={explanationPhotoSrc(q)}
                figures={q.explanationPhoto.figures.map((f, index) => ({ ...f, index }))}
                hidden={form.hiddenExplanationFigures}
                onChange={(hiddenExplanationFigures) => setForm({ ...form, hiddenExplanationFigures })}
                boxes={form.explanationFigureBoxes}
                onRecrop={(explanationFigureBoxes) => setForm({ ...form, explanationFigureBoxes })}
              />
            </div>
          )}
          {hasAnswer(q) && (
            <div className="-mt-3">
              <ExplanationPhoto q={q} onDone={onPhotoExplained} />
              {photoAnswerNotice}
            </div>
          )}
          <label className="block">
            備註
            <input
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
          <div className="flex gap-2">
            <button onClick={() =>
                patch(
                  q.options.length
                    ? {
                        ...form,
                        answerText: answerTextOf(form.options, form.correctOptions),
                      }
                    : form,
                )
              } disabled={missingCorrect || blankOption} className="flex-1 py-2 rounded-xl bg-slate-900 text-white disabled:opacity-50">
              儲存
            </button>
            <button onClick={() => setEditing(false)} className="flex-1 py-2 rounded-xl border border-slate-300">
              取消
            </button>
          </div>
        </div>
      )}

      {!editing && (
        <div className="grid grid-cols-3 gap-2 text-sm">
          <button onClick={startEdit} className="py-2 rounded-xl border border-slate-200">
            修改
          </button>
          <button
            onClick={() => patch({ mastered: !q.mastered })}
            className="py-2 rounded-xl border border-slate-200"
          >
            {q.mastered ? "↩取消精熟" : "標為精熟"}
          </button>
          <button onClick={remove} className="py-2 rounded-xl border border-slate-200 text-rose-600">
            刪除
          </button>
        </div>
      )}
    </div>
  );
}
