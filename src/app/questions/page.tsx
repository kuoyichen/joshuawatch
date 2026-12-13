"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { WrongQuestion } from "@/lib/types";
import { Tags, formatDateTime } from "@/components/QuestionView";

export default function QuestionsPage() {
  const [all, setAll] = useState<WrongQuestion[] | null>(null);
  const [subject, setSubject] = useState("");
  const [type, setType] = useState("");
  const [hideMastered, setHideMastered] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/questions")
      .then((r) => (r.ok ? r.json() : r.json().then((d) => Promise.reject(new Error(d.error || "讀取失敗")))))
      .then((d) => setAll(d.questions))
      .catch((e) => setError(e.message));
  }, []);

  const subjects = useMemo(() => [...new Set(all?.map((q) => q.subject))], [all]);
  const types = useMemo(() => [...new Set(all?.map((q) => q.questionType))], [all]);

  // 依 科目 → 單元 分組
  const groups = useMemo(() => {
    const m = new Map<string, Map<string, WrongQuestion[]>>();
    for (const q of all ?? []) {
      if (subject && q.subject !== subject) continue;
      if (type && q.questionType !== type) continue;
      if (hideMastered && q.mastered) continue;
      if (!m.has(q.subject)) m.set(q.subject, new Map());
      const t = m.get(q.subject)!;
      if (!t.has(q.topic)) t.set(q.topic, []);
      t.get(q.topic)!.push(q);
    }
    return m;
  }, [all, subject, type, hideMastered]);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">錯題本</h1>

      <div className="flex flex-wrap gap-2 text-sm">
        <select value={subject} onChange={(e) => setSubject(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 bg-white">
          <option value="">全部科目</option>
          {subjects.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select value={type} onChange={(e) => setType(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 bg-white">
          <option value="">全部題型</option>
          {types.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={hideMastered} onChange={(e) => setHideMastered(e.target.checked)} />
          隱藏已精熟
        </label>
      </div>

      {error && <p className="text-red-600">{error}</p>}
      {all === null && !error && <p className="text-slate-500">載入中…</p>}
      {all?.length === 0 && (
        <p className="text-slate-500">
          還沒有錯題。<Link href="/add" className="text-blue-600 underline">拍照新增第一題</Link>
        </p>
      )}

      {[...groups.entries()].map(([s, topics]) => (
        <section key={s} className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">{s}</h2>
            <Link href={`/review?subject=${encodeURIComponent(s)}`} className="text-sm text-blue-600">
              複習這科 →
            </Link>
          </div>
          {[...topics.entries()].map(([t, qs]) => (
            <div key={t} className="rounded-xl bg-white border border-slate-200">
              <h3 className="px-4 pt-3 text-sm font-medium text-slate-600">
                {t}（{qs.length}）
              </h3>
              <ul className="divide-y divide-slate-100">
                {qs.map((q) => (
                  <li key={q.id}>
                    <Link href={`/questions/${q.id}`} className="block px-4 py-3 space-y-1">
                      <p className="line-clamp-2">{q.questionText}</p>
                      <div className="flex items-center justify-between gap-2">
                        <Tags q={q} />
                        <span className="text-xs text-slate-400 shrink-0">{formatDateTime(q.createdAt)}</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
