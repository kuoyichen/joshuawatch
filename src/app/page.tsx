"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { WrongQuestion } from "@/lib/types";
import { isDue, STAGE_LABELS, STAGE_TIPS } from "@/lib/schedule";
import { NotifyToggle } from "@/components/NotifyToggle";

export default function Home() {
  const [questions, setQuestions] = useState<WrongQuestion[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/questions")
      .then((r) => (r.ok ? r.json() : r.json().then((d) => Promise.reject(new Error(d.error || "讀取失敗")))))
      .then((d) => setQuestions(d.questions))
      .catch((e) => setError(e.message));
  }, []);

  const pending = questions?.filter((q) => !q.mastered) ?? [];
  const due = questions?.filter((q) => isDue(q)) ?? [];
  const bySubject = new Map<string, number>();
  for (const q of pending) bySubject.set(q.subject, (bySubject.get(q.subject) ?? 0) + 1);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">錯題本</h1>
        <p className="text-slate-500 text-sm">拍下考卷，框選錯題，每天練習一下。</p>
      </header>

      <section className="grid grid-cols-3 gap-3 text-center">
        <Stat label="全部錯題" value={questions?.length} />
        <Stat label="今天要複習" value={questions ? due.length : undefined} />
        <Stat
          label="已精熟"
          value={questions ? questions.length - pending.length : undefined}
        />
      </section>

      {error && <p className="text-red-600 text-sm">{error}</p>}

      <section className="space-y-3">
        <Link
          href="/review"
          className="block w-full text-center py-5 rounded-2xl bg-blue-600 text-white text-xl font-semibold shadow"
        >
          🔁 {due.length ? `開始今天的複習（${due.length} 題）` : "開始複習錯題"}
        </Link>
        <Link
          href="/add"
          className="block w-full text-center py-4 rounded-2xl bg-white border border-slate-300 text-lg font-medium"
        >
          📷 拍照新增錯題
        </Link>
      </section>

      <NotifyToggle />

      <section className="rounded-2xl bg-white border border-slate-200 p-4">
        <h2 className="font-semibold mb-2">📅 複習間隔</h2>
        <ul className="space-y-1.5 text-sm">
          {STAGE_LABELS.map((label, i) => (
            <li key={label}>
              <b>{label}</b>：<span className="text-slate-600">{STAGE_TIPS[i]}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-slate-400 mt-2">答對才會進入下一階段；答錯就隔天再練一次。四次都完成即「已精熟」。</p>
      </section>

      {bySubject.size > 0 && (
        <section>
          <h2 className="font-semibold mb-2">依科目複習</h2>
          <div className="flex flex-wrap gap-2">
            {[...bySubject.entries()].map(([s, n]) => (
              <Link
                key={s}
                href={`/review?subject=${encodeURIComponent(s)}`}
                className="px-3 py-2 rounded-xl bg-white border border-slate-200"
              >
                {s} <span className="text-slate-400">({n})</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value?: number }) {
  return (
    <div className="rounded-xl bg-white border border-slate-200 py-3">
      <div className="text-2xl font-bold">{value ?? "–"}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  );
}
