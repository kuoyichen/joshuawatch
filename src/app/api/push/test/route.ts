import { NextResponse } from "next/server";
import { sendDailyReminder } from "@/lib/reminder";

// 立刻送出一則提醒，用來確認通知有設定成功。
export async function POST() {
  return NextResponse.json(await sendDailyReminder(true));
}
