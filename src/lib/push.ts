import * as webpush from "web-push";
type PushSubscription = webpush.PushSubscription;
import { redis } from "./redis";

const VAPID_KEY = "push:vapid";
const SUBS_KEY = "push:subs"; // hash：endpoint → subscription JSON

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

/** VAPID 金鑰第一次使用時自動產生並存在 Redis，不需要另外設定環境變數。 */
export async function vapidKeys(): Promise<VapidKeys> {
  const r = redis();
  const existing = await r.get<VapidKeys>(VAPID_KEY);
  if (existing?.publicKey) return existing;
  const keys = webpush.generateVAPIDKeys();
  // 若同時有其他請求先寫入，就用先寫入的那組
  const ok = await r.set(VAPID_KEY, keys, { nx: true });
  return ok ? keys : ((await r.get<VapidKeys>(VAPID_KEY)) as VapidKeys);
}

export async function saveSubscription(sub: PushSubscription) {
  await redis().hset(SUBS_KEY, { [sub.endpoint]: JSON.stringify(sub) });
}

export async function removeSubscription(endpoint: string) {
  await redis().hdel(SUBS_KEY, endpoint);
}

export async function subscriptionCount(): Promise<number> {
  return redis().hlen(SUBS_KEY);
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export interface SendResult {
  sent: number;
  removed: number;
  /** 每個訂閱的結果（endpoint → "ok" 或錯誤代碼），用來診斷「通知沒送出」。 */
  results: Record<string, string>;
}

/** 推播給所有已訂閱的裝置；失效或金鑰不符的訂閱會自動移除。 */
export async function sendToAll(payload: PushPayload): Promise<SendResult> {
  const keys = await vapidKeys();
  webpush.setVapidDetails("https://joshuawatch.vercel.app", keys.publicKey, keys.privateKey);
  const all = (await redis().hgetall<Record<string, unknown>>(SUBS_KEY)) ?? {};
  let sent = 0;
  let removed = 0;
  const results: Record<string, string> = {};
  await Promise.all(
    Object.entries(all).map(async ([endpoint, raw]) => {
      try {
        const sub = (typeof raw === "string" ? JSON.parse(raw) : raw) as PushSubscription;
        await webpush.sendNotification(sub, JSON.stringify(payload), { TTL: 60 * 60 * 12, urgency: "high" });
        sent++;
        results[endpoint] = "ok";
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        results[endpoint] = status ? `HTTP ${status}` : String((err as Error)?.message ?? err).slice(0, 120);
        // 404/410：訂閱已失效；400/403：訂閱資料壞掉或 VAPID 金鑰不符，都無法再用
        if (status === 400 || status === 403 || status === 404 || status === 410) {
          await removeSubscription(endpoint);
          removed++;
        }
        console.error("推播失敗", endpoint.slice(0, 60), status, (err as { body?: string }).body ?? err);
      }
    }),
  );
  return { sent, removed, results };
}
