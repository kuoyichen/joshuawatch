import { NextRequest, NextResponse } from "next/server";
import { sendDailyReminder } from "@/lib/reminder";
import { subscriptionCount } from "@/lib/push";

export const dynamic = "force-dynamic";

// 立刻送出一則提醒，用來確認通知有設定成功。
// 回傳這台裝置（endpoint）的結果，讓前端知道是否要重新訂閱。
export async function POST(req: NextRequest) {
  const { endpoint } = ((await req.json().catch(() => ({}))) ?? {}) as { endpoint?: string };
  try {
    const r = await sendDailyReminder(true);
    const mine = endpoint ? (r.results?.[endpoint] ?? "not-subscribed") : undefined;
    return NextResponse.json({ ...r, results: undefined, mine, subscriptions: await subscriptionCount() });
  } catch (e) {
    return NextResponse.json({ sent: 0, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
