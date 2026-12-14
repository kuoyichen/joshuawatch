import { NextRequest, NextResponse } from "next/server";
import { sendDailyReminder } from "@/lib/reminder";

export const dynamic = "force-dynamic";

// 由 Vercel Cron 每天呼叫一次（見 vercel.json）。若有設定 CRON_SECRET 會驗證。
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await sendDailyReminder());
}
