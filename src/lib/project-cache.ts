"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { Project } from "./types";
import { refreshQuestions } from "./question-cache";
import { apiUrl } from "@/lib/site";

/** 專案清單的前端快取（localStorage），作法同錯題清單。 */
const STORAGE_KEY = "wq:projects:v1";

let list: Project[] | null = null;
let inflight: Promise<Project[]> | null = null;
const listeners = new Set<() => void>();

function setList(next: Project[]) {
  list = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {}
  for (const l of listeners) l();
}

function readStored() {
  if (list !== null || typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) list = JSON.parse(raw);
  } catch {
    list = null;
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(url), {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `操作失敗（${res.status}）`);
  return data as T;
}

export function refreshProjects(): Promise<Project[]> {
  inflight ??= call<{ projects: Project[] }>("/api/projects")
    .then((d) => {
      setList(d.projects);
      return d.projects;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export async function createProject(name: string): Promise<Project> {
  const { project } = await call<{ project: Project }>("/api/projects", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
  readStored();
  setList([...(list ?? []), project]);
  return project;
}

export async function renameProject(id: string, name: string): Promise<void> {
  const { project } = await call<{ project: Project }>(`/api/projects/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
  readStored();
  setList((list ?? []).map((p) => (p.id === id ? project : p)));
}

export async function removeProject(id: string): Promise<void> {
  await call(`/api/projects/${id}`, { method: "DELETE" });
  readStored();
  setList((list ?? []).filter((p) => p.id !== id));
  // 專案裡的題目變回未分類
  refreshQuestions().catch(() => {});
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useProjects() {
  const projects = useSyncExternalStore(
    subscribe,
    () => list,
    () => null,
  );
  useEffect(() => {
    if (list === null) {
      readStored();
      if (list !== null) for (const l of listeners) l();
    }
    refreshProjects().catch(() => {});
  }, []);
  return projects;
}
