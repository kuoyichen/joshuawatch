import { NextRequest, NextResponse } from "next/server";
import { getQuestion, saveQuestion } from "@/lib/store";
import { readImage } from "@/lib/blob";
import { detectFigures } from "@/lib/recognize";
import { needsFigureDetect } from "@/lib/figures";

export const maxDuration = 60;

// 舊錯題補找題目中的圖（新錯題在辨識時就會一併找好）；舊版沒分出選項各自的圖時也重找一次。
export async function POST(_req: NextRequest, ctx: RouteContext<"/api/questions/[id]/figures">) {
  const { id } = await ctx.params;
  const q = await getQuestion(id);
  if (!q) return NextResponse.json({ error: "找不到這題" }, { status: 404 });
  if (!needsFigureDetect(q)) return NextResponse.json({ question: q });
  try {
    const img = await readImage(q);
    if (!img) throw new Error("讀不到原始照片");
    const figures = await detectFigures(img, q.options);
    const latest = (await getQuestion(id)) ?? q;
    const updated = { ...latest, figures };
    await saveQuestion(updated);
    return NextResponse.json({ question: updated });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "找圖失敗" }, { status: 500 });
  }
}
