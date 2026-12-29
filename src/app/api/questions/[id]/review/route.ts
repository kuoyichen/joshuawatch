import { NextRequest, NextResponse } from "next/server";
import { getQuestion, saveReviewed, withReview } from "@/lib/store";
import { withVariantUsed } from "@/lib/variant";

// 直接記錄一次複習結果（舊介面，保留相容）。
export async function POST(req: NextRequest, ctx: RouteContext<"/api/questions/[id]/review">) {
  const { id } = await ctx.params;
  const q = await getQuestion(id);
  if (!q) return NextResponse.json({ error: "找不到這題" }, { status: 404 });

  const { result, variant } = (await req.json()) as { result?: string; variant?: unknown };
  if (result !== "correct" && result !== "wrong") {
    return NextResponse.json({ error: "result 必須是 correct 或 wrong" }, { status: 400 });
  }
  const reviewed = withReview(q, result === "correct");
  // 沒作答直接算答對時也看過類似題的答案了
  const updated = variant && variant === q.variant?.createdAt ? withVariantUsed(reviewed) : reviewed;
  await saveReviewed(q, updated);
  return NextResponse.json({ question: updated });
}
