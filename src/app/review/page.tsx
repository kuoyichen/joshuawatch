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
import { recordSessionAnswer, useTodayEntries } from "@/lib/review-session";
import { DailyReport } from "@/components/DailyReport";
import { isDue, stageOf, STAGE_LABELS, STAGE_TIPS, TOTAL_STAGES } from "@/lib/schedule";

function Review() {
  const params = useSearchParams();
  const subject = params.get("subject") ?? "";
  const project = params.get("project") ?? "";
  const projectName = useProjects()?.find((p) => p.id === project)?.name ?? (project === "none" ? "未分類" : "");
  const mode = params.get("mode") === "all" ? "all" : "due";
  const { questions: all, error } = useQuestions();
  const session = useTodayEntries(all);
  // 目前這題（挑題當下的內容，作答後不會跟著變）；undefined 表示還沒挑，null 表示沒有題目
  const [q, setQ] = useState<WrongQuestion | null | undefined>(undefined);
  const [round, setRound] = useState(0);
  const [showPhoto, setShowPhoto] = useState(false);
  // 自由練習時，這一輪已經練過的題目（避免一直出同一題）
  const [practiced, setPracticed] = useState<Set<string>>(() => new Set());

  // 題目清單在前端，挑下一題不需要再等伺服器
  const pick = useCallback(
    (list: WrongQuestion[], exclude?: string, done?: ReadonlySet<string>) =>
      pickForReview(list, {
        subject: subject || undefined,
        project: project || undefined,
        excludeId: exclude,
        mode,
        practiced: done,
      }),
    [subject, project, mode],
  );

  // 拿到題目清單時挑第一題；之後清單在背景更新不會換題，
  // 只有在原本沒有題目（例如快取是空的）時才補挑
  const [seenAll, setSeenAll] = useState<typeof all | undefined>(undefined);
  if (all !== seenAll) {
    setSeenAll(all);
    if (all && (q === undefined || q === null)) setQ(pick(all));
  }

  const inScope = (all ?? []).filter((x) => (!subject || x.subject === subject) && inProject(x, project));
  const remaining = inScope.filter((x) => isDue(x)).length;
  const loading = q === undefined;

  function loadNext(exclude?: string) {
    if (!all) return;
    setShowPhoto(false);
    let done = practiced;
    if (exclude) {
      done = new Set(practiced).add(exclude);
      // 範圍內每題都練過一輪了，就重新開始一輪
      if (inScope.every((x) => done.has(x.id))) done = new Set([exclude]);
      setPracticed(done);
    }
    setQ(pick(all, exclude, done));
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
          {mode === "all" ? `這輪已練 ${practiced.size}／${inScope.length} 題` : `剩 ${remaining} 題`}
        </span>
      </div>

      {error && <p className="text-rose-600">{error}</p>}

      {!loading && !q && mode !== "all" && session.length > 0 && all && (
        <div className="pt-4">
          <DailyReport entries={session} questions={all} />
        </div>
      )}

      {!loading && !q && (
        <div className={`${mode !== "all" && session.length > 0 ? "pt-4 pb-8" : "py-16"} text-center space-y-4`}>
          <p>{mode === "all" ? "這個範圍還沒有錯題。" : "今天的複習都完成了！"}</p>
          <div className="flex flex-wrap justify-center gap-2">
            {mode !== "all" && (
              <Link
                href={`/review?mode=all${subject ? `&subject=${encodeURIComponent(subject)}` : ""}${project ? `&project=${project}` : ""}`}
                className="inline-block px-4 py-2 rounded-xl border border-slate-300"
              >
                {subject || projectName ? `再練習${projectName ? `・${projectName}` : ""}${subject ? `・${subject}` : ""}` : "再練習"}
              </Link>
            )}
            {mode !== "all" && (subject || project) && (
              <Link href="/review?mode=all" className="inline-block px-4 py-2 rounded-xl border border-slate-300">
                再練習全部科目
              </Link>
            )}
            <Link href="/add" className="inline-block px-4 py-2 rounded-xl bg-slate-900 text-white">
              新增錯題
            </Link>
          </div>
          {mode !== "all" && <p className="text-xs text-slate-400">再練習會記錄對錯，但不會改變複習排程。</p>}
        </div>
      )}

      {q && mode === "all" && (
        <p className="text-xs text-slate-400">自由練習：會記錄對錯，但不會改變複習排程。練完一輪會自動重新開始。</p>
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
            onAnswered={mode === "all" ? undefined : (correct, answer) => recordSessionAnswer({ id: q.id, correct, answer })}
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

// 網址參數（科目、專案、模式）改變時重新挑題，
// 例如從「今天的複習都完成了」點「再練習」時，不會沿用剛才「沒有題目」的狀態
function ReviewKeyed() {
  const params = useSearchParams();
  return <Review key={params.toString()} />;
}

export default function ReviewPage() {
  return (
    <Suspense>
      <ReviewKeyed />
    </Suspense>
  );
}
