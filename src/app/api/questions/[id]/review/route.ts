import { NextRequest, NextResponse } from "next/server";
import { getQuestion, saveQuestion } from "@/lib/store";

// 記錄一次複習結果。連續答對 3 次自動標為「已精熟」。
export async function POST(req: NextRequest, ctx: RouteContext<"/api/questions/[id]/review">) {
  const { id } = await ctx.params;
  const q = await getQuestion(id);
  if (!q) return NextResponse.json({ error: "找不到這題" }, { status: 404 });

  const { result } = (await req.json()) as { result?: string };
  if (result !== "correct" && result !== "wrong") {
    return NextResponse.json({ error: "result 必須是 correct 或 wrong" }, { status: 400 });
  }

  const streak = result === "correct" ? (q.streak ?? 0) + 1 : 0;
  const updated = {
    ...q,
    reviewCount: q.reviewCount + 1,
    correctCount: q.correctCount + (result === "correct" ? 1 : 0),
    lastReviewedAt: new Date().toISOString(),
    lastResult: result,
    streak,
    mastered: streak >= 3 ? true : result === "wrong" ? false : q.mastered,
  } as const;
  await saveQuestion(updated);
  return NextResponse.json({ question: updated });
}
