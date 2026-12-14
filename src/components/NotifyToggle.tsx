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
    <section className="rounded-2xl bg-white border border-slate-200 p-4 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">🔔 複習提醒</h2>
          <p className="text-xs text-slate-500">每天傍晚 6 點，有到期的錯題就會通知你</p>
        </div>
        {state === "off" && (
          <button onClick={enable} disabled={busy} className="shrink-0 px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold">
            {busy ? "設定中…" : "開啟通知"}
          </button>
        )}
        {state === "on" && (
          <span className="shrink-0 px-3 py-1 rounded-full bg-emerald-100 text-emerald-700 text-sm">已開啟</span>
        )}
      </div>
      {state === "on" && (
        <div className="flex gap-3 text-sm">
          <button onClick={test} disabled={busy} className="text-blue-600 underline">傳送測試通知</button>
          <button onClick={disable} disabled={busy} className="text-slate-500 underline">關閉通知</button>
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
