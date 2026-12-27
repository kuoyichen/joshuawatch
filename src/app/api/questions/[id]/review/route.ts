import { NextRequest, NextResponse } from "next/server";
import { getQuestion, saveReviewed, withReview } from "@/lib/store";

// 直接記錄一次複習結果（舊介面，保留相容）。
export async function POST(req: NextRequest, ctx: RouteContext<"/api/questions/[id]/review">) {
  const { id } = await ctx.params;
  const q = await getQuestion(id);
  if (!q) return NextResponse.json({ error: "找不到這題" }, { status: 404 });

  const { result } = (await req.json()) as { result?: string };
  if (result !== "correct" && result !== "wrong") {
    return NextResponse.json({ error: "result 必須是 correct 或 wrong" }, { status: 400 });
  }
  const updated = withReview(q, result === "correct");
  await saveReviewed(q, updated);
  return NextResponse.json({ question: updated });
}
