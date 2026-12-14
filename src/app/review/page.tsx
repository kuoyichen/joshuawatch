"use client";

import Link from "next/link";
import { useCallback, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import type { WrongQuestion } from "@/lib/types";
import { QuestionBody, Tags, formatDateTime } from "@/components/QuestionView";
import { AnswerForm } from "@/components/AnswerForm";
import { useQuestions, upsertCachedQuestion } from "@/lib/question-cache";
import { inProject, pickForReview } from "@/lib/review-logic";
import { useProjects } from "@/lib/project-cache";
import { isDue, stageOf, STAGE_LABELS, STAGE_TIPS, TOTAL_STAGES } from "@/lib/schedule";

function Review() {
  const params = useSearchParams();
  const subject = params.get("subject") ?? "";
  const project = params.get("project") ?? "";
  const projectName = useProjects()?.find((p) => p.id === project)?.name ?? (project === "none" ? "未分類" : "");
  const mode = params.get("mode") === "all" ? "all" : "due";
  const { questions: all, error } = useQuestions();
  // 目前這題（挑題當下的內容，作答後不會跟著變）；undefined 表示還沒挑，null 表示沒有題目
  const [q, setQ] = useState<WrongQuestion | null | undefined>(undefined);
  const [round, setRound] = useState(0);
  const [showPhoto, setShowPhoto] = useState(false);

  // 題目清單在前端，挑下一題不需要再等伺服器
  const pick = useCallback(
    (list: WrongQuestion[], exclude?: string) =>
      pickForReview(list, { subject: subject || undefined, project: project || undefined, excludeId: exclude, mode }),
    [subject, project, mode],
  );

  // 拿到題目清單時挑第一題；之後清單在背景更新不會換題，
  // 只有在原本沒有題目（例如快取是空的）時才補挑
  const [seenAll, setSeenAll] = useState(all);
  if (all !== seenAll) {
    setSeenAll(all);
    if (all && (q === undefined || q === null)) setQ(pick(all));
  }

  const remaining = (all ?? []).filter((x) => (!subject || x.subject === subject) && inProject(x, project) && isDue(x)).length;
  const loading = q === undefined;

  function loadNext(exclude?: string) {
    if (!all) return;
    setShowPhoto(false);
    setQ(pick(all, exclude));
    setRound((r) => r + 1);
    window.scrollTo({ top: 0 });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h1 className="text-xl font-semibold">
          {mode === "all" ? "自由練習" : "今日複習"}
          {projectName && `・${projectName}`}
          {subject && `・${subject}`}
        </h1>
        <span className="text-sm text-slate-500">
          剩 {remaining} 題
        </span>
      </div>

      {error && <p className="text-rose-600">{error}</p>}

      {!loading && !q && (
        <div className="py-16 text-center space-y-4">
          <p className="text-4xl"></p>
          <p>{mode === "all" ? "沒有未精熟的錯題了！" : "今天的複習都完成了！"}</p>
          <div className="flex flex-wrap justify-center gap-2">
            {mode !== "all" && (
              <Link
                href={`/review?mode=all${subject ? `&subject=${encodeURIComponent(subject)}` : ""}${project ? `&project=${project}` : ""}`}
                className="inline-block px-4 py-2 rounded-xl border border-slate-300"
              >
                想多練：自由練習
              </Link>
            )}
            <Link href="/add" className="inline-block px-4 py-2 rounded-xl bg-slate-900 text-white">
              新增錯題
            </Link>
          </div>
          {mode !== "all" && <p className="text-xs text-slate-400">自由練習會記錄對錯，但不會改變複習排程。</p>}
        </div>
      )}

      {q && (
        <article className="space-y-5 pt-2">
          <Tags q={q} />
          {isDue(q) && stageOf(q) < TOTAL_STAGES && (
            <div className="border-l-2 border-slate-900 pl-3 py-0.5 text-sm">
              <b>{STAGE_LABELS[stageOf(q)]}</b>（第 {stageOf(q) + 1}/{TOTAL_STAGES} 次）
              <p className="text-slate-500">{STAGE_TIPS[stageOf(q)]}</p>
            </div>
          )}
          <QuestionBody q={q} showImage={showPhoto} showOptions={false} />
          {!showPhoto && (
            <button onClick={() => setShowPhoto(true)} className="text-sm text-slate-900 underline">
              查看原始照片
            </button>
          )}
          {q.keyConcepts.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-slate-600">提示：相關觀念</summary>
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
            key={`${q.id}-${round}`}
            q={q}
            onGraded={upsertCachedQuestion}
            onNext={() => loadNext(q.id)}
          />
          <button
            onClick={() => loadNext(q.id)}
            className="w-full text-sm text-slate-500"
          >
            跳過這題
          </button>
        </article>
      )}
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
