import { NextRequest, NextResponse } from "next/server";
import { sendDailyReminder } from "@/lib/reminder";
import { getReminderHours, taipeiHour } from "@/lib/reminder-times";

export const dynamic = "force-dynamic";

// 由 Vercel Cron 在每個整點（台灣時間 7~22 點）各呼叫一次（見 vercel.json）。
// 只有在使用者選的提醒時段才會真的推播；若有設定 CRON_SECRET 會驗證。
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const param = Number(req.nextUrl.searchParams.get("h"));
  const hour = Number.isInteger(param) && req.nextUrl.searchParams.has("h") ? param : taipeiHour();
  const hours = await getReminderHours();
  if (!hours.includes(hour)) return NextResponse.json({ hour, skipped: "not a reminder hour" });
  return NextResponse.json({ hour, ...(await sendDailyReminder(false, hour)) });
}
