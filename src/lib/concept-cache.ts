"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { Concept } from "./types";
import { apiUrl } from "@/lib/site";

/** 觀念寶典的前端快取（localStorage），作法同錯題清單：先顯示上次的資料，背景再更新。 */
const STORAGE_KEY = "wq:concepts:v1";

let list: Concept[] | null = null;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function setList(next: Concept[]) {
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
    headers: typeof init?.body === "string" ? { "Content-Type": "application/json" } : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `操作失敗（${res.status}）`);
  return data as T;
}

function refreshConcepts(): Promise<void> {
  inflight ??= call<{ concepts: Concept[] }>("/api/concepts")
    .then((d) => setList(d.concepts))
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export async function createConcept(form: FormData): Promise<Concept> {
  const { concept } = await call<{ concept: Concept }>("/api/concepts", { method: "POST", body: form });
  readStored();
  // 還沒載入過清單時不寫入，免得只有一筆的清單被當成全部
  if (list) setList([concept, ...list]);
  return concept;
}

export async function updateConcept(id: string, body: Partial<Concept>): Promise<void> {
  const { concept } = await call<{ concept: Concept }>(`/api/concepts/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
  setList((list ?? []).map((c) => (c.id === id ? concept : c)));
}

export async function removeConcept(id: string): Promise<void> {
  await call(`/api/concepts/${id}`, { method: "DELETE" });
  setList((list ?? []).filter((c) => c.id !== id));
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useConcepts() {
  const concepts = useSyncExternalStore(
    subscribe,
    () => list,
    () => null,
  );
  const [error, setError] = useState("");
  useEffect(() => {
    if (list === null) {
      readStored();
      if (list !== null) for (const l of listeners) l();
    }
    refreshConcepts().catch((e: Error) => setError(e.message));
  }, []);
  return { concepts, error };
}
