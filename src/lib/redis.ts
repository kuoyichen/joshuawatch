import { Redis } from "@upstash/redis";

// 讀取 UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN，
// 若沒有則退回 Vercel 整合時自動建立的 KV_REST_API_URL / KV_REST_API_TOKEN。
let client: Redis | null = null;

export function redis(): Redis {
  if (!client) {
    const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
    if (!url || !token) {
      throw new Error("尚未設定 Upstash Redis（KV_REST_API_URL / KV_REST_API_TOKEN）環境變數");
    }
    client = new Redis({ url, token });
  }
  return client;
}
