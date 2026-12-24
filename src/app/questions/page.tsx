"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { WrongQuestion } from "@/lib/types";
import { useQuestions, upsertCachedQuestion } from "@/lib/question-cache";
import { useProjects, renameProject, removeProject, createProject } from "@/lib/project-cache";
import { inProject } from "@/lib/review-logic";
import { Tags, formatDateTime } from "@/components/QuestionView";
import { Chip, ProjectPicker } from "@/components/ProjectPicker";
import { MathText } from "@/components/MathText";
import { apiUrl, questionHref } from "@/lib/site";

export default function QuestionsPage() {
  const { questions: all, error } = useQuestions();
  const [subject, setSubject] = useState("");
  const [type, setType] = useState("");
  const [hideMastered, setHideMastered] = useState(false);
  const projects = useProjects();
  const [project, setProject] = useState(""); // "" 全部、"none" 未分類、或專案 id
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [moveTo, setMoveTo] = useState("");
  const [moving, setMoving] = useState(false);
  const [msg, setMsg] = useState("");

  const current = projects?.find((p) => p.id === project);
  const countIn = (id: string) => all?.filter((q) => inProject(q, id)).length ?? 0;

  function toggle(id: string) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function moveSelected() {
    setMoving(true);
    setMsg("");
    const ids = [...selected];
    const results = await Promise.all(
      ids.map((id) =>
        fetch(apiUrl(`/api/questions/${id}`), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectId: moveTo || null }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => d && upsertCachedQuestion(d.question))
          .then(() => true, () => false),
      ),
    );
    const failed = results.filter((ok) => !ok).length;
    setMoving(false);
    setSelected(new Set());
    setSelecting(false);
    const target = projects?.find((p) => p.id === moveTo)?.name ?? "未分類";
    setMsg(failed ? `有 ${failed} 題移動失敗` : `已將 ${ids.length} 題移到「${target}」`);
  }

  async function addProject() {
    const name = prompt("新專案名稱（例如：第二次段考）")?.trim();
    if (!name) return;
    try {
      const p = await createProject(name);
      setProject(p.id);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "建立失敗");
    }
  }

  async function rename() {
    if (!current) return;
    const name = prompt("專案名稱", current.name)?.trim();
    if (name && name !== current.name) await renameProject(current.id, name).catch((e) => setMsg(e.message));
  }

  async function remove() {
    if (!current) return;
    if (!confirm(`刪除專案「${current.name}」？裡面的題目不會刪除，會變回未分類。`)) return;
    await removeProject(current.id).catch((e) => setMsg(e.message));
    setProject("");
  }

  const subjects = useMemo(() => [...new Set(all?.map((q) => q.subject))], [all]);
  const types = useMemo(() => [...new Set(all?.map((q) => q.questionType))], [all]);

  // 依 科目 → 單元 分組
  const groups = useMemo(() => {
    const m = new Map<string, Map<string, WrongQuestion[]>>();
    for (const q of all ?? []) {
      if (!inProject(q, project)) continue;
      if (subject && q.subject !== subject) continue;
      if (type && q.questionType !== type) continue;
      if (hideMastered && q.mastered) continue;
      if (!m.has(q.subject)) m.set(q.subject, new Map());
      const t = m.get(q.subject)!;
      if (!t.has(q.topic)) t.set(q.topic, []);
      t.get(q.topic)!.push(q);
    }
    return m;
  }, [all, project, subject, type, hideMastered]);

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h1 className="text-xl font-semibold">錯題本</h1>
        {all && all.length > 0 && (
          <button
            onClick={() => {
              setSelecting(!selecting);
              setSelected(new Set());
              setMsg("");
            }}
            className="text-sm text-slate-500"
          >
            {selecting ? "完成" : "整理到專案"}
          </button>
        )}
      </div>

      <div className="-mx-4 px-4 overflow-x-auto">
        <div className="flex gap-2 text-sm w-max">
          <Chip active={project === ""} onClick={() => setProject("")}>
            全部 {all?.length ?? ""}
          </Chip>
          {projects?.map((p) => (
            <Chip key={p.id} active={project === p.id} onClick={() => setProject(p.id)}>
              {p.name} {countIn(p.id)}
            </Chip>
          ))}
          {projects && projects.length > 0 && countIn("none") > 0 && (
            <Chip active={project === "none"} onClick={() => setProject("none")}>
              未分類 {countIn("none")}
            </Chip>
          )}
          <button
            onClick={addProject}
            className="rounded-full border border-dashed border-slate-300 px-3 py-1 text-slate-500 whitespace-nowrap"
          >
            ＋ 新專案
          </button>
        </div>
      </div>

      {current && (
        <div className="flex items-center justify-between text-sm border-y border-slate-100 py-2.5">
          <Link href={`/review?project=${current.id}`} className="text-slate-900">
            複習這個專案 →
          </Link>
          <span className="flex gap-4 text-slate-500">
            <button onClick={rename}>重新命名</button>
            <button onClick={remove} className="text-rose-600">刪除</button>
          </span>
        </div>
      )}

      {selecting && (
        <div className="space-y-2 rounded-xl border border-slate-200 p-3 text-sm">
          <p className="text-slate-500">勾選題目，選擇要移到哪個專案：</p>
          <ProjectPicker value={moveTo} onChange={setMoveTo} />
          <button
            onClick={moveSelected}
            disabled={selected.size === 0 || moving}
            className="w-full py-2.5 rounded-xl bg-slate-900 text-white font-medium disabled:opacity-40"
          >
            {moving ? "移動中…" : `移動 ${selected.size} 題`}
          </button>
        </div>
      )}
      {msg && <p className="text-sm text-slate-500">{msg}</p>}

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

      {error && <p className="text-rose-600">{error}</p>}
      {all === null && !error && <p className="text-slate-500">載入中…</p>}
      {all?.length === 0 && (
        <p className="text-slate-500">
          還沒有錯題。<Link href="/add" className="text-slate-900 underline">拍照新增第一題</Link>
        </p>
      )}

      {all && all.length > 0 && groups.size === 0 && (
        <p className="py-8 text-center text-sm text-slate-500">
          {project ? "這個專案還沒有題目。用「整理到專案」把題目移進來，或新增錯題時選這個專案。" : "沒有符合的題目。"}
        </p>
      )}

      {[...groups.entries()].map(([s, topics]) => (
        <section key={s} className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">{s}</h2>
            <Link
              href={`/review?subject=${encodeURIComponent(s)}${project ? `&project=${project}` : ""}`}
              className="text-sm text-slate-900"
            >
              複習這科 →
            </Link>
          </div>
          {[...topics.entries()].map(([t, qs]) => (
            <div key={t} className="border-t border-slate-100">
              <h3 className="px-4 pt-3 text-sm font-medium text-slate-600">
                {t}（{qs.length}）
              </h3>
              <ul className="divide-y divide-slate-100">
                {qs.map((q) => (
                  <li key={q.id} className="flex items-start">
                    {selecting && (
                      <input
                        type="checkbox"
                        checked={selected.has(q.id)}
                        onChange={() => toggle(q.id)}
                        className="mt-4 ml-1 w-4 h-4 accent-slate-900"
                        aria-label="選取"
                      />
                    )}
                    <Link
                      href={questionHref(q.id)}
                      onClick={(e) => {
                        if (selecting) {
                          e.preventDefault();
                          toggle(q.id);
                        }
                      }}
                      className="flex-1 min-w-0 block px-4 py-3 space-y-1"
                    >
                      <p className="line-clamp-2"><MathText text={q.questionText} /></p>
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
