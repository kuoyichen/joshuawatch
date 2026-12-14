"use client";

import { useEffect, useState } from "react";

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function getRegistration() {
  return navigator.serviceWorker.register("/sw.js");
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
    fetch("/api/push/settings")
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
      const res = await fetch("/api/push/settings", {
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
      const reg = await getRegistration();
      await navigator.serviceWorker.ready;
      const { publicKey } = await (await fetch("/api/push/key")).json();
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        }));
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub),
      });
      if (!res.ok) throw new Error("訂閱失敗");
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
        await fetch("/api/push/subscribe", {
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
    const r = await (await fetch("/api/push/test", { method: "POST" })).json();
    setMsg(r.sent > 0 ? "已送出一則測試通知，請看看手機通知欄。" : "測試通知沒有送出，請稍後再試。");
  }

  return (
    <section className="space-y-2 py-1">
      <div className="flex items-center justify-between gap-3">
        <div>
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
      {state === "on" && available.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs text-slate-500">提醒時段（點一下開關，複習完了當天就不會再吵你）</p>
          <div className="flex flex-wrap gap-1.5">
            {available.map((h) => {
              const on = hours.includes(h);
              return (
                <button
                  key={h}
                  onClick={() => toggleHour(h)}
                  aria-pressed={on}
                  className={`w-12 py-1 rounded-lg border text-xs tabular-nums ${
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
      {state === "on" && (
        <div className="flex gap-4 text-xs">
          <button onClick={test} disabled={busy} className="text-slate-500 underline underline-offset-4">傳送測試通知</button>
          <button onClick={disable} disabled={busy} className="text-slate-400 underline underline-offset-4">關閉通知</button>
        </div>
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
