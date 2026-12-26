import { NextRequest, NextResponse } from "next/server";
import { getQuestion, saveQuestion } from "@/lib/store";
import { deleteImage, readImage } from "@/lib/blob";
import { explainAnswer } from "@/lib/recognize";
import { hasAnswer, isSameAnswer } from "@/lib/review-logic";

export const maxDuration = 120;

// 以目前存的正確答案（可能是使用者改正過的）重新寫詳解；只更新詳解，不會動到答案。
export async function POST(_req: NextRequest, ctx: RouteContext<"/api/questions/[id]/explain">) {
  const { id } = await ctx.params;
  const q = await getQuestion(id);
  if (!q) return NextResponse.json({ error: "找不到這題" }, { status: 404 });
  if (!hasAnswer(q)) return NextResponse.json({ error: "這題還沒有正確答案" }, { status: 400 });

  try {
    const explanation = await explainAnswer(q, await readImage(q));
    // 生成要花一點時間，存檔前重新讀一次，避免蓋掉期間的修改
    const latest = await getQuestion(id);
    if (!latest) return NextResponse.json({ error: "找不到這題" }, { status: 404 });
    if (!isSameAnswer(q, latest)) {
      return NextResponse.json({ error: "生成期間答案又改過了，請再按一次" }, { status: 409 });
    }
    const updated = { ...latest, explanation, explanationStale: false, explanationPhoto: undefined };
    await saveQuestion(updated);
    if (latest.explanationPhoto) await deleteImage(latest.explanationPhoto.imageUrl);
    return NextResponse.json({ question: updated });
  } catch (err) {
    console.error("重新生成詳解失敗", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "重新生成詳解失敗" }, { status: 500 });
  }
}
