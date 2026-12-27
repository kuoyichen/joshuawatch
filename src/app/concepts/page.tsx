"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Concept } from "@/lib/types";
import { removeConcept, updateConcept, useConcepts } from "@/lib/concept-cache";
import { splitTables } from "@/lib/table";
import { ConceptBody, conceptImageSrc } from "@/components/ConceptView";
import { Chip } from "@/components/ProjectPicker";

const ADD_HREF = "/add?type=concept";

/** 觀念寶典：把拍過的講義觀念依科目、章節排在同一頁，一次複習完。 */
export default function ConceptsPage() {
  const { concepts, error } = useConcepts();
  const [picked, setPicked] = useState("");

  const subjects = useMemo(() => [...new Set(concepts?.map((c) => c.subject))], [concepts]);
  // 選的科目可能因為修改或刪除而不存在了，這時顯示全部
  const subject = subjects.includes(picked) ? picked : "";

  // 依 科目 → 章節 分組
  const groups = useMemo(() => {
    const m = new Map<string, Map<string, Concept[]>>();
    for (const c of concepts ?? []) {
      if (subject && c.subject !== subject) continue;
      if (!m.has(c.subject)) m.set(c.subject, new Map());
      const t = m.get(c.subject)!;
      t.set(c.topic, [...(t.get(c.topic) ?? []), c]);
    }
    return m;
  }, [concepts, subject]);

  return (
    <div className="space-y-6">
      <div className="flex items-baseline justify-between">
        <h1 className="text-xl font-semibold">觀念寶典</h1>
        {concepts && concepts.length > 0 && (
          <Link href={ADD_HREF} className="text-sm text-slate-500">
            ＋ 拍照新增
          </Link>
        )}
      </div>

      {error && <p className="text-sm text-rose-600">{error}</p>}
      {concepts === null && !error && <p className="text-slate-500">載入中…</p>}
      {concepts?.length === 0 && (
        <div className="space-y-4 py-8 text-center">
          <p className="text-sm text-slate-500">把講義上的觀念拍下來，之後在這裡一次複習。</p>
          <Link href={ADD_HREF} className="block w-full py-3.5 rounded-xl bg-slate-900 text-white font-medium">
            拍照新增觀念
          </Link>
        </div>
      )}

      {subjects.length > 1 && (
        <div className="-mx-5 px-5 overflow-x-auto">
          <div className="flex gap-2 text-sm w-max">
            <Chip active={subject === ""} onClick={() => setPicked("")}>
              全部 {concepts!.length}
            </Chip>
            {subjects.map((s) => (
              <Chip key={s} active={subject === s} onClick={() => setPicked(s)}>
                {s} {concepts!.filter((c) => c.subject === s).length}
              </Chip>
            ))}
          </div>
        </div>
      )}

      {[...groups.entries()].map(([s, topics]) => (
        <section key={s} className="space-y-6">
          <h2 className="font-medium">{s}</h2>
          {[...topics.entries()].map(([t, items]) => (
            <div key={t}>
              <h3 className="text-sm text-slate-400">
                {t}（{items.length}）
              </h3>
              <ul className="divide-y divide-slate-100">
                {items.map((c) => (
                  <li key={c.id} className="py-5">
                    <ConceptItem c={c} />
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

const FIELDS = [
  ["title", "名稱"],
  ["subject", "科目"],
  ["topic", "章節"],
  ["note", "備註"],
] as const;

function ConceptItem({ c }: { c: Concept }) {
  const [form, setForm] = useState<Pick<Concept, "title" | "subject" | "topic" | "content" | "note"> | null>(null);
  const [showPhoto, setShowPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失敗");
    } finally {
      setBusy(false);
    }
  }

  const save = () =>
    run(async () => {
      await updateConcept(c.id, form!);
      setForm(null);
    });

  function remove() {
    if (confirm(`確定要刪除「${c.title}」嗎？`)) run(() => removeConcept(c.id));
  }

  if (form) {
    const blank = [form.title, form.subject, form.topic, form.content].some((v) => !v.trim());
    return (
      <div className="space-y-4 text-sm">
        {FIELDS.map(([key, label]) => (
          <label key={key} className="block">
            {label}
            <input
              value={form[key]}
              onChange={(e) => setForm({ ...form, [key]: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
        ))}
        <label className="block">
          內容
          <textarea
            value={form.content}
            onChange={(e) => setForm({ ...form, content: e.target.value })}
            rows={8}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
          />
          {splitTables(form.content).some((b) => b.kind === "table") && (
            <span className="text-xs text-slate-400">表格的每一列是一行，格子之間用 | 隔開。</span>
          )}
        </label>
        {error && <p className="text-rose-600">{error}</p>}
        <div className="flex gap-2">
          <button
            onClick={save}
            disabled={busy || blank}
            className="flex-1 py-2 rounded-xl bg-slate-900 text-white disabled:opacity-50"
          >
            {busy ? "儲存中…" : "儲存"}
          </button>
          <button onClick={() => setForm(null)} className="flex-1 py-2 rounded-xl border border-slate-300">
            取消
          </button>
        </div>
      </div>
    );
  }

  return (
    <article className="space-y-3">
      <ConceptBody c={c} />
      {showPhoto && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={conceptImageSrc(c)} alt="講義原始照片" className="w-full rounded-lg border border-slate-100" />
      )}
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <div className="flex gap-5 text-xs text-slate-400">
        <button onClick={() => setShowPhoto(!showPhoto)} className="py-1">
          {showPhoto ? "收起照片" : "看原始照片"}
        </button>
        <button
          onClick={() => {
            setError("");
            setForm({ title: c.title, subject: c.subject, topic: c.topic, content: c.content, note: c.note });
          }}
          className="py-1"
        >
          修改
        </button>
        <button onClick={remove} disabled={busy} className="py-1">
          刪除
        </button>
      </div>
    </article>
  );
}
