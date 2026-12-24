"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { WrongQuestion } from "./types";
import { apiUrl } from "@/lib/site";

/**
 * 前端的錯題清單快取：先顯示上次載入的資料（存在 localStorage），
 * 同時在背景向伺服器拿最新資料，畫面不用每次都等網路。
 */
const STORAGE_KEY = "wq:questions:v1";

let list: WrongQuestion[] | null = null;
let loaded = false; // 這次開啟 app 後是否已拿到伺服器的最新資料
let inflight: Promise<WrongQuestion[]> | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function persist() {
  try {
    if (list) localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // 空間不足等情況就不快取
  }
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

function setList(next: WrongQuestion[]) {
  list = next;
  persist();
  emit();
}

/** 向伺服器重新載入（同時間只會發一次請求）。 */
export function refreshQuestions(): Promise<WrongQuestion[]> {
  inflight ??= fetch(apiUrl("/api/questions"))
    .then((r) => (r.ok ? r.json() : r.json().then((d) => Promise.reject(new Error(d.error || "讀取失敗")))))
    .then((d: { questions: WrongQuestion[] }) => {
      loaded = true;
      setList(d.questions);
      return d.questions;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** 新增或更新一題（伺服器回傳最新資料後呼叫）。 */
export function upsertCachedQuestion(q: WrongQuestion) {
  readStored();
  if (!list) return;
  const i = list.findIndex((x) => x.id === q.id);
  setList(i >= 0 ? list.map((x) => (x.id === q.id ? q : x)) : [q, ...list]);
}

export function removeCachedQuestion(id: string) {
  readStored();
  if (list) setList(list.filter((x) => x.id !== id));
}

export function getCachedQuestion(id: string): WrongQuestion | undefined {
  readStored();
  return list?.find((x) => x.id === id);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/**
 * 取得錯題清單：先回傳快取，並在背景更新。
 * `fresh` 表示已經拿到這次開啟後伺服器的最新資料。
 */
export function useQuestions() {
  const questions = useSyncExternalStore(
    subscribe,
    () => list,
    () => null,
  );
  const [error, setError] = useState("");

  useEffect(() => {
    if (list === null) {
      readStored();
      if (list !== null) emit();
    }
    refreshQuestions().catch((e: Error) => setError(e.message));
  }, []);

  return { questions, error, fresh: loaded };
}

/** 從快取取得單一題（沒有則為 undefined），讓詳細頁不必等網路就能先顯示。 */
export function useCachedQuestion(id: string): WrongQuestion | undefined {
  return useSyncExternalStore(
    subscribe,
    () => getCachedQuestion(id),
    () => undefined,
  );
}
