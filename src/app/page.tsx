"use client";

import Link from "next/link";
import { useQuestions } from "@/lib/question-cache";
import { isDue, STAGE_LABELS, STAGE_TIPS } from "@/lib/schedule";
import { IS_PAGES } from "@/lib/site";
import { NotifyToggle } from "@/components/NotifyToggle";
import { useProjects } from "@/lib/project-cache";
import { ReviewCalendar } from "@/components/ReviewCalendar";
import { PracticeChart } from "@/components/PracticeChart";
import { UploadChart } from "@/components/UploadChart";
import { useTodayEntries } from "@/lib/review-session";

export default function Home() {
  const { questions, error } = useQuestions();
  const session = useTodayEntries(questions);

  const due = questions?.filter((q) => isDue(q)) ?? [];
  const mastered = questions?.filter((q) => q.mastered).length ?? 0;
  const dueBySubject = new Map<string, number>();
  const projects = useProjects() ?? [];
  const byProject = projects.map((p) => ({
    p,
    total: questions?.filter((q) => q.projectId === p.id).length ?? 0,
    due: due.filter((q) => q.projectId === p.id).length,
  }));
  for (const q of due) dueBySubject.set(q.subject, (dueBySubject.get(q.subject) ?? 0) + 1);
  const totalBySubject = new Map<string, number>();
  for (const q of questions ?? []) totalBySubject.set(q.subject, (totalBySubject.get(q.subject) ?? 0) + 1);
  const allDone = questions !== null && questions.length > 0 && due.length === 0;

  return (
    <div className="space-y-10 pt-6">
      <header>
        <p className="text-sm text-slate-400">錯題本</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">
          {questions === null ? "　" : due.length ? `今天要複習 ${due.length} 題` : "今天的複習完成了"}
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          共 {questions?.length ?? "–"} 題・已精熟 {questions ? mastered : "–"} 題
        </p>
      </header>

      {error && <p className="text-sm text-rose-600">{error}</p>}

      <section className="space-y-3">
        <Link
          href={allDone ? "/review?mode=all" : "/review"}
          className="block w-full text-center py-3.5 rounded-xl bg-slate-900 text-white font-medium"
        >
          {allDone ? "再練習（全部）" : "開始複習"}
        </Link>
        <Link href="/add" className="block w-full text-center py-3.5 rounded-xl border border-slate-200 font-medium">
          拍照新增錯題
        </Link>
        {session.length > 0 && (
          <Link href="/report" className="block text-center text-sm text-slate-500 underline">
            今日成果報告（{session.filter((e) => e.correct).length}/{session.length} 題答對）
          </Link>
        )}
      </section>

      {byProject.length > 0 && (
        <section>
          <div className="flex items-baseline justify-between mb-2">
            <h2 className="text-xs text-slate-400">我的專案</h2>
            <Link href="/questions" className="text-xs text-slate-400">管理 ›</Link>
          </div>
          <ul className="divide-y divide-slate-100 border-y border-slate-100">
            {byProject.map(({ p, total, due: n }) => (
              <li key={p.id}>
                <Link href={`/review?project=${p.id}${n ? "" : "&mode=all"}`} className="flex justify-between py-3 text-sm">
                  <span>{p.name}</span>
                  <span className="text-slate-400">
                    {n ? `今天 ${n} 題` : `共 ${total} 題`} ›
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {totalBySubject.size > 0 && (
        <section>
          <h2 className="text-xs text-slate-400 mb-2">依科目複習・練習</h2>
          <ul className="divide-y divide-slate-100 border-y border-slate-100">
            {[...totalBySubject.entries()].map(([s, total]) => {
              const n = dueBySubject.get(s) ?? 0;
              return (
                <li key={s}>
                  <Link
                    href={`/review?subject=${encodeURIComponent(s)}${n ? "" : "&mode=all"}`}
                    className="flex justify-between py-3 text-sm"
                  >
                    <span>{s}</span>
                    <span className="text-slate-400">{n ? `今天 ${n} 題` : `已複習完・再練習（${total} 題）`} ›</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {questions !== null && (
        <>
          <ReviewCalendar questions={questions} />
          <PracticeChart />
          <UploadChart questions={questions} />
        </>
      )}

      <section className="space-y-4">
        {/* 提醒只在正式網站開啟，避免同一台裝置收到兩份通知 */}
        {!IS_PAGES && <NotifyToggle />}
        <details className="group text-sm">
          <summary className="cursor-pointer list-none flex justify-between text-slate-500">
            複習間隔 <span className="text-slate-300 group-open:rotate-90 transition">›</span>
          </summary>
          <ul className="mt-3 space-y-2">
            {STAGE_LABELS.map((label, i) => (
              <li key={label} className="flex gap-3">
                <span className="w-24 shrink-0 text-slate-900">{label}</span>
                <span className="text-slate-500">{STAGE_TIPS[i]}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-400">答對才進入下一階段，答錯隔天再練。四次完成即精熟；精熟後練習時答錯，隔天會再複習。</p>
        </details>
      </section>
    </div>
  );
}
