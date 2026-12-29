import { NextRequest, NextResponse } from "next/server";
import { getReviewDays, recordReviewDays } from "@/lib/store";
import { dayKey } from "@/lib/schedule";

function failed(err: unknown) {
  console.error(err);
  return NextResponse.json({ error: err instanceof Error ? err.message : "讀取失敗" }, { status: 500 });
}

/** 複習日曆：有複習的日期、當天題目沒做完的日期、每天做完和剩下的題數，以及從哪天開始記錄。 */
export async function GET() {
  try {
    return NextResponse.json(await getReviewDays());
  } catch (err) {
    return failed(err);
  }
}

/** 補上手機還留著、但伺服器沒有的複習日期：送 { days: ["2026-12-26"] }。 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { days?: unknown };
  const today = dayKey();
  const days = (Array.isArray(body.days) ? body.days : [])
    .filter((d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today)
    .slice(0, 400);
  try {
    await recordReviewDays(days);
    return NextResponse.json(await getReviewDays());
  } catch (err) {
    return failed(err);
  }
}
