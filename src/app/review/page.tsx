"use client";

import Link from "next/link";
import { useCallback, useLayoutEffect, useRef, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import type { WrongQuestion } from "@/lib/types";
import { QuestionBody, Tags, formatDateTime } from "@/components/QuestionView";
import { AnswerForm } from "@/components/AnswerForm";
import { useQuestions, upsertCachedQuestion } from "@/lib/question-cache";
import { inProject, pickForReview } from "@/lib/review-logic";
import { useProjects } from "@/lib/project-cache";
import { recordSessionAnswer, useTodayEntries } from "@/lib/review-session";
import { Scratchpad, type ScratchpadHandle } from "@/components/Scratchpad";
import { clearDraft, draftKey, draftQuestion, skipDraft } from "@/lib/draft";
import { DailyReport } from "@/components/DailyReport";
import { shouldUseVariant, variantQuestion } from "@/lib/variant";
import { apiUrl, questionHref } from "@/lib/site";
import { isDue, stageOf, STAGE_LABELS, STAGE_TIPS, TOTAL_STAGES } from "@/lib/schedule";

/** 這次複習出過的一題；q 是挑題當下的內容，作答後不會跟著變，null 表示沒有題目了。 */
interface Step {
  key: number;
  q: WrongQuestion | null;
}

function Review() {
  const params = useSearchParams();
  const subject = params.get("subject") ?? "";
  const project = params.get("project") ?? "";
  const projectName = useProjects()?.find((p) => p.id === project)?.name ?? (project === "none" ? "未分類" : "");
  const mode = params.get("mode") === "all" ? "all" : "due";
  const { questions: all, error } = useQuestions();
  const session = useTodayEntries(all);
  // 這次出過的題目，最後一個是目前進行到的；還沒挑題時是空的
  const [steps, setSteps] = useState<Step[]>([]);
  // 正在看第幾個；按「上一題」時往前移
  const [pos, setPos] = useState(0);
  const [answered, setAnswered] = useState<Set<number>>(() => new Set());
  // 離開每一題時捲到哪裡，回來時從同一個地方接著看（例如剛才的詳解）
  const scrolls = useRef(new Map<number, number>());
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

  /** 上次做到一半（切到別的畫面或 App）的題目，回來時接著做。 */
  function resume(list: WrongQuestion[]) {
    const q = draftQuestion(list);
    return q && (!subject || q.subject === subject) && inProject(q, project) && (mode === "all" || isDue(q)) ? q : null;
  }

  // 拿到題目清單時挑第一題；之後清單在背景更新不會換題，
  // 只有在原本沒有題目（例如快取是空的）時才補挑
  const [seenAll, setSeenAll] = useState<typeof all | undefined>(undefined);
  if (all !== seenAll) {
    setSeenAll(all);
    const last = steps.at(-1);
    if (all && !last?.q) setSteps([...steps.slice(0, -1), { key: last?.key ?? 0, q: resume(all) ?? pick(all) }]);
    else if (all) {
      // 先用快取出了題，伺服器上已經換成新的類似題：還沒作答就換過去
      const swapped = steps.map((s) => {
        const latest = s.q && !answered.has(s.key) ? all.find((x) => x.id === s.q!.id) : undefined;
        return latest && shouldUseVariant(latest) && latest.variant?.createdAt !== s.q!.variant?.createdAt
          ? { ...s, q: latest }
          : s;
      });
      if (swapped.some((s, i) => s !== steps[i])) setSteps(swapped);
    }
  }

  const inScope = (all ?? []).filter((x) => (!subject || x.subject === subject) && inProject(x, project));
  const remaining = inScope.filter((x) => isDue(x)).length;
  const viewing = steps[pos];
  const viewingKey = viewing?.key;
  const ended = !!viewing && !viewing.q;

  useLayoutEffect(() => {
    if (viewingKey !== undefined) window.scrollTo({ top: scrolls.current.get(viewingKey) ?? 0 });
  }, [viewingKey]);

  function goTo(next: number) {
    if (viewingKey !== undefined) scrolls.current.set(viewingKey, window.scrollY);
    setPos(next);
  }

  function loadNext(exclude: string) {
    // 正在回頭看之前的題目：往後走一題，不另外挑新題
    if (pos < steps.length - 1) return goTo(pos + 1);
    if (!all) return;
    let done: Set<string> = new Set(practiced).add(exclude);
    // 範圍內每題都練過一輪了，就重新開始一輪
    if (inScope.every((x) => done.has(x.id))) done = new Set([exclude]);
    setPracticed(done);
    const q = pick(all, exclude, done);
    // 之前跳過的題目又輪到時，拿掉當時沒作答的那一份，避免同一題作答兩次
    const kept = steps.filter((s) => s.q?.id !== q?.id || answered.has(s.key));
    setSteps([...kept, { key: steps[steps.length - 1].key + 1, q }]);
    goTo(kept.length);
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

      {steps.length > 1 && (
        <div data-no-ink className="sticky top-0 z-10 -mx-5 flex justify-between bg-white/90 px-5 backdrop-blur text-sm">
          <button
            type="button"
            onClick={() => goTo(pos - 1)}
            disabled={pos === 0}
            className="flex items-center gap-1 py-2.5 pr-4 disabled:text-slate-300"
          >
            <Arrow d="M10 3 5 8l5 5" />
            上一題
          </button>
          {pos < steps.length - 1 && (
            <button type="button" onClick={() => goTo(pos + 1)} className="flex items-center gap-1 py-2.5 pl-4">
              下一題
              <Arrow d="m6 3 5 5-5 5" />
            </button>
          )}
        </div>
      )}

      {error && <p className="text-rose-600">{error}</p>}

      {/* 從複習結果回頭看題目時只是藏起來，產生到一半的報告不用重來 */}
      {steps.length > 0 && !steps[steps.length - 1].q && mode !== "all" && session.length > 0 && all && (
        <div hidden={!ended} className="pt-4">
          <DailyReport entries={session} questions={all} />
        </div>
      )}

      {ended && (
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
          {mode !== "all" && <p className="text-xs text-slate-400">再練習會記錄對錯。已精熟的題目答錯，明天會重新複習。</p>}
        </div>
      )}

      {viewing?.q && mode === "all" && (
        <p className="text-xs text-slate-400">自由練習：會記錄對錯。今天到期的題目算完成今天的複習；已精熟的題目答錯，明天會重新複習。練完一輪會自動重新開始。</p>
      )}

      {/* 看過的題目留在畫面上但藏起來，回上一題時作答結果和詳解都還在 */}
      {steps.map(
        (step, i) =>
          step.q && (
            <ReviewItem
              key={`${step.key}:${step.q.variant?.createdAt ?? ""}`}
              q={step.q}
              hidden={i !== pos}
              onAnswered={(correct, answer, variant) => {
                setAnswered((prev) => new Set(prev).add(step.key));
                if (mode !== "all") recordSessionAnswer({ id: step.q!.id, correct, answer, variant });
              }}
              onNext={() => loadNext(step.q!.id)}
            />
          ),
      )}
    </div>
  );
}

function Arrow({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 16 16" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

function ReviewItem({
  q,
  hidden,
  onAnswered,
  onNext,
}: {
  q: WrongQuestion;
  hidden: boolean;
  onAnswered: (correct: boolean, answer: string, variant?: string) => void;
  onNext: () => void;
}) {
  const [showPhoto, setShowPhoto] = useState(false);
  const [variant, setVariant] = useState(() => (shouldUseVariant(q) ? variantQuestion(q) : null));
  const [answered, setAnswered] = useState(false);
  const ink = useRef<ScratchpadHandle>(null);
  const draft = draftKey(q.id, variant ? q.variant?.createdAt : undefined);
  const [report, setReport] = useState<"" | "sending" | "sent" | "failed">("");

  function next() {
    skipDraft(draft); // 跳過的題目留著筆跡，回上一題時還在；交出答案時已經清掉了
    onNext();
  }

  /** 類似題有問題：以後不再出。還沒作答就直接換成原題。 */
  async function reportVariant() {
    setReport("sending");
    try {
      const res = await fetch(apiUrl(`/api/questions/${q.id}/variant/report`), { method: "POST" });
      if (!res.ok) throw new Error();
      upsertCachedQuestion((await res.json()).question);
      setReport("sent");
      if (!answered) {
        clearDraft(draft);
        setVariant(null);
      }
    } catch {
      setReport("failed");
    }
  }

  return (
    <article hidden={hidden} className="relative space-y-5 pt-2">
      <Tags q={q} />
      {isDue(q) && stageOf(q) < TOTAL_STAGES && (
        <div className="border-l-2 border-slate-900 pl-3 py-0.5 text-sm">
          <b>{STAGE_LABELS[stageOf(q)]}</b>（第 {stageOf(q) + 1}/{TOTAL_STAGES} 次）
          <p className="text-slate-500">{STAGE_TIPS[stageOf(q)]}</p>
        </div>
      )}
      {variant && (
        <p className="text-sm text-slate-500">這是 AI 依你的錯題出的類似題，觀念相同、內容不同。</p>
      )}
      <QuestionBody q={variant ?? q} showImage={showPhoto && !variant} showOptions={false} />
      {/* 看照片後只藏起來、不拿掉，題目區塊的段數才不會變（暫存的筆跡靠它對位置） */}
      {!variant && (
        <button hidden={showPhoto} onClick={() => setShowPhoto(true)} className="text-sm text-slate-900 underline">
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
        key={variant ? "variant" : "original"}
        q={q}
        variant={variant}
        onGraded={upsertCachedQuestion}
        draftKey={draft}
        getInk={() => ink.current?.snapshot() ?? null}
        onAnswered={(correct, answer) => {
          setAnswered(true);
          clearDraft(draft);
          onAnswered(correct, answer, variant ? q.variant?.createdAt : undefined);
        }}
        onNext={next}
      />
      {variant && (
        <div className="flex justify-center gap-5 text-sm text-slate-500">
          {answered && <Link href={questionHref(q.id)} className="underline">看原題</Link>}
          {report === "sent" ? (
            <span>已回報，下次改出原題</span>
          ) : (
            <button onClick={reportVariant} disabled={report === "sending"} className="underline disabled:opacity-50">
              {answered ? "這題有問題，不再出" : "這題有問題，改做原題"}
            </button>
          )}
        </div>
      )}
      {report === "failed" && <p className="text-center text-sm text-rose-600">沒有回報成功，請再按一次</p>}
      <button
        onClick={next}
        className="w-full text-sm text-slate-500"
      >
        跳過這題
      </button>
      {/* 離開時拿掉，回來再從暫存放回筆跡（交出答案後就不留）；key 不能和上面的 AnswerForm 相同，否則作答區會重複出現 */}
      {!hidden && <Scratchpad key={variant ? "ink-variant" : "ink-original"} ref={ink} draftKey={answered ? null : draft} />}
    </article>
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
