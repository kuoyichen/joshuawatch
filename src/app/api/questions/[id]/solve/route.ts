import { NextRequest, NextResponse } from "next/server";
import { getQuestion } from "@/lib/store";
import { ensureAnswer } from "@/lib/ensure-answer";

export const maxDuration = 120;

// 替沒有答案的錯題補上答案與解析（已經有答案則直接回傳）。
export async function POST(_req: NextRequest, ctx: RouteContext<"/api/questions/[id]/solve">) {
  const { id } = await ctx.params;
  const q = await getQuestion(id);
  if (!q) return NextResponse.json({ error: "找不到這題" }, { status: 404 });
  try {
    return NextResponse.json({ question: await ensureAnswer(q) });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "解題失敗" }, { status: 500 });
  }
}
