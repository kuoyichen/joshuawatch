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

/** 推播給所有已訂閱的裝置；失效的訂閱會自動移除。 */
export async function sendToAll(payload: PushPayload): Promise<{ sent: number; removed: number }> {
  const keys = await vapidKeys();
  webpush.setVapidDetails("https://joshuawatch.vercel.app", keys.publicKey, keys.privateKey);
  const all = (await redis().hgetall<Record<string, unknown>>(SUBS_KEY)) ?? {};
  let sent = 0;
  let removed = 0;
  await Promise.all(
    Object.entries(all).map(async ([endpoint, raw]) => {
      const sub = (typeof raw === "string" ? JSON.parse(raw) : raw) as PushSubscription;
      try {
        await webpush.sendNotification(sub, JSON.stringify(payload), { TTL: 60 * 60 * 12 });
        sent++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await removeSubscription(endpoint);
          removed++;
        } else {
          console.error("推播失敗", status, err);
        }
      }
    }),
  );
  return { sent, removed };
}
