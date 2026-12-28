import { NextRequest, NextResponse } from "next/server";
import { reportVariant } from "@/lib/prepare-variants";

// 使用者回報類似題有問題，之後不再出這一題，改回複習原題。
export async function POST(_req: NextRequest, ctx: RouteContext<"/api/questions/[id]/variant/report">) {
  const { id } = await ctx.params;
  const question = await reportVariant(id);
  if (!question) return NextResponse.json({ error: "找不到這題" }, { status: 404 });
  return NextResponse.json({ question });
}
