import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// 診斷用：只顯示環境變數是否存在與前綴，不顯示內容；並用兩種方式測試 Claude 金鑰。
export async function GET() {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  const authToken = process.env.ANTHROPIC_AUTH_TOKEN;
  const prefix = (v?: string) => (v ? `${v.slice(0, 11)}…（長度 ${v.length}）` : null);

  async function probe(headers: Record<string, string>) {
    try {
      const r = await fetch("https://api.anthropic.com/v1/models?limit=1", {
        headers: { "anthropic-version": "2023-06-01", ...headers },
        cache: "no-store",
      });
      const text = await r.text();
      return { status: r.status, body: r.ok ? "OK" : text.slice(0, 200) };
    } catch (e) {
      return { status: 0, body: String(e) };
    }
  }

  const key = authToken || apiKey;
  return NextResponse.json({
    env: {
      ANTHROPIC_API_KEY: prefix(apiKey),
      ANTHROPIC_AUTH_TOKEN: prefix(authToken),
      BLOB_READ_WRITE_TOKEN: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
      BLOB_ACCESS: process.env.BLOB_ACCESS ?? null,
      KV_REST_API_URL: Boolean(process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL),
      VERCEL_ENV: process.env.VERCEL_ENV ?? null,
    },
    claude: key
      ? {
          viaXApiKey: await probe({ "x-api-key": key }),
          viaBearer: await probe({ Authorization: `Bearer ${key}` }),
        }
      : "沒有設定金鑰",
  });
}
