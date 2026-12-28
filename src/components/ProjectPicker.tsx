"use client";

import { useState } from "react";
import { createProject, useProjects } from "@/lib/project-cache";

/**
 * 選擇專案的一排標籤，最後一個是「＋ 新專案」可直接輸入名稱建立。
 * value 為空字串代表「不指定（未分類）」。
 */
export function ProjectPicker({
  value,
  onChange,
  noneLabel = "未分類",
}: {
  value: string;
  onChange: (id: string) => void;
  noneLabel?: string;
}) {
  const projects = useProjects() ?? [];
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  async function add() {
    if (!name.trim()) return setAdding(false);
    try {
      const p = await createProject(name.trim());
      onChange(p.id);
      setName("");
      setAdding(false);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "建立失敗");
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-2 text-sm">
        <Chip active={value === ""} onClick={() => onChange("")}>
          {noneLabel}
        </Chip>
        {projects.map((p) => (
          <Chip key={p.id} active={value === p.id} onClick={() => onChange(p.id)}>
            {p.name}
          </Chip>
        ))}
        {adding ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
            className="flex gap-1"
          >
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={add}
              placeholder="專案名稱"
              className="w-32 rounded-full border border-slate-300 px-3 py-1"
            />
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="rounded-full border border-dashed border-slate-300 px-3 py-1 text-slate-500"
          >
            ＋ 新專案
          </button>
        )}
      </div>
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}

export function Chip({
  active,
  disabled,
  onClick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`rounded-full px-3 py-1 border whitespace-nowrap disabled:opacity-40 ${
        active ? "bg-slate-900 border-slate-900 text-white" : "border-slate-200 text-slate-600"
      }`}
    >
      {children}
    </button>
  );
}
