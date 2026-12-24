"use client";

import { useEffect, useState } from "react";
import { apiUrl } from "@/lib/site";

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function getRegistration() {
  return navigator.serviceWorker.register("/sw.js");
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array) {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
}

/**
 * 確保這台裝置有用「目前伺服器的金鑰」訂閱，並把訂閱存到伺服器。
 * fresh = true 時會先取消舊訂閱再重新訂閱（舊訂閱失效時用）。
 */
async function ensureSubscribed(fresh = false): Promise<PushSubscription> {
  const reg = await getRegistration();
  await navigator.serviceWorker.ready;
  const { publicKey } = await (await fetch(apiUrl("/api/push/key"))).json();
  const key = urlBase64ToUint8Array(publicKey);
  let sub = await reg.pushManager.getSubscription();
  if (sub && (fresh || !sameKey(sub.options?.applicationServerKey, key))) {
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const res = await fetch(apiUrl("/api/push/subscribe"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(sub),
  });
  if (!res.ok) throw new Error("訂閱失敗，請稍後再試");
  return sub;
}

async function sendTest(endpoint: string) {
  const res = await fetch(apiUrl("/api/push/test"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint }),
  });
  return (await res.json().catch(() => ({}))) as { sent?: number; mine?: string; error?: string };
}

/** 開啟／關閉複習提醒通知。 */
export function NotifyToggle() {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [hours, setHours] = useState<number[]>([]);
  const [available, setAvailable] = useState<number[]>([]);

  useEffect(() => {
    if (state !== "on") return;
    fetch(apiUrl("/api/push/settings"))
      .then((r) => r.json())
      .then((d) => {
        setHours(d.hours ?? []);
        setAvailable(d.available ?? []);
      })
      .catch(() => {});
  }, [state]);

  async function toggleHour(h: number) {
    const prev = hours;
    const next = hours.includes(h) ? hours.filter((x) => x !== h) : [...hours, h].sort((a, b) => a - b);
    setHours(next);
    try {
      const res = await fetch(apiUrl("/api/push/settings"), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hours: next }),
      });
      if (!res.ok) throw new Error();
      setHours((await res.json()).hours);
    } catch {
      setHours(prev);
      setMsg("提醒時段儲存失敗，請稍後再試。");
    }
  }

  useEffect(() => {
    (async () => {
      const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const standalone = window.matchMedia("(display-mode: standalone)").matches;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setState(isIOS && !standalone ? "ios-install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") return setState("denied");
      const reg = await getRegistration();
      const sub = await reg.pushManager.getSubscription();
      setState(sub ? "on" : "off");
      // 每次打開都把訂閱同步到伺服器（伺服器那邊若被清掉或金鑰換過，會自動補回）
      if (sub && Notification.permission === "granted") ensureSubscribed().catch(() => {});
    })().catch(() => setState("unsupported"));
  }, []);

  async function enable() {
    setBusy(true);
    setMsg("");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      await ensureSubscribed();
      setState("on");
      await test();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "開啟通知失敗");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const reg = await getRegistration();
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch(apiUrl("/api/push/subscribe"), {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setState("off");
      setMsg("");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    setMsg("傳送中…");
    try {
      let sub = await ensureSubscribed();
      let r = await sendTest(sub.endpoint);
      if (r.mine !== "ok" && !r.error) {
        // 這台裝置的訂閱失效了：重新訂閱一次再試
        sub = await ensureSubscribed(true);
        r = await sendTest(sub.endpoint);
      }
      if (r.mine === "ok") setMsg("已送出一則測試通知，請看看手機通知欄。");
      else setMsg(`測試通知沒有送出（${r.error ?? r.mine ?? "未知原因"}），請關閉通知後再重新開啟一次。`);
    } catch (e) {
      setMsg(`測試通知沒有送出（${e instanceof Error ? e.message : "未知原因"}）`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-2 py-1">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm text-slate-900">複習提醒</h2>
          <p className="text-xs text-slate-500">
            {state === "on" && hours.length > 0
              ? `每天 ${hours.map((h) => `${h} 點`).join("、")}，還有沒複習的錯題就會通知你`
              : state === "on"
                ? "目前沒有選提醒時段，請在下面選幾個時間"
                : "一天提醒好幾次，還有沒複習的錯題就會通知你"}
          </p>
        </div>
        {state === "off" && (
          <button onClick={enable} disabled={busy} className="shrink-0 px-3 py-1.5 rounded-lg border border-slate-200 text-sm">
            {busy ? "設定中…" : "開啟通知"}
          </button>
        )}
        {state === "on" && (
          <span className="shrink-0 text-sm text-emerald-600">已開啟</span>
        )}
      </div>
      {state === "on" && (
        // 預設收起來，點「調整提醒時段」才展開，不會一直佔著首頁
        <details className="group text-xs">
          <summary className="cursor-pointer list-none flex justify-between text-slate-500">
            調整提醒時段 <span className="text-slate-300 group-open:rotate-90 transition">›</span>
          </summary>
          <div className="mt-2 space-y-3">
            {available.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-slate-500">點一下開關時段，複習完了當天就不會再吵你</p>
                <div className="flex flex-wrap gap-1.5">
                  {available.map((h) => {
                    const on = hours.includes(h);
                    return (
                      <button
                        key={h}
                        onClick={() => toggleHour(h)}
                        aria-pressed={on}
                        className={`w-12 py-1 rounded-lg border tabular-nums ${
                          on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 text-slate-500"
                        }`}
                      >
                        {h}:00
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="flex gap-4">
              <button onClick={test} disabled={busy} className="text-slate-500 underline underline-offset-4">傳送測試通知</button>
              <button onClick={disable} disabled={busy} className="text-slate-400 underline underline-offset-4">關閉通知</button>
            </div>
          </div>
        </details>
      )}
      {state === "denied" && (
        <p className="text-sm text-rose-600">通知被封鎖了。請到瀏覽器的網站設定，把這個網站的「通知」改成允許，再重新整理。</p>
      )}
      {state === "ios-install" && (
        <p className="text-sm text-slate-600">iPhone 需要先用 Safari 按「分享 → 加入主畫面」，再從主畫面打開錯題本，才能開啟通知。</p>
      )}
      {state === "unsupported" && <p className="text-sm text-slate-600">這個瀏覽器不支援通知，請改用 Chrome 或 Safari 開啟。</p>}
      {msg && <p className="text-sm text-slate-600">{msg}</p>}
    </section>
  );
}
