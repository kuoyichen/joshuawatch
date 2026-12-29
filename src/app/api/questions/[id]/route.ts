import { NextRequest, NextResponse } from "next/server";
import { deleteQuestion, getQuestion, saveQuestion } from "@/lib/store";
import { isSameAnswer } from "@/lib/review-logic";
import { withBoxes, withHidden, type Box } from "@/lib/figures";
import { deleteImage } from "@/lib/blob";
import { isVariantOutdated } from "@/lib/variant";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/questions/[id]">) {
  const { id } = await ctx.params;
  const q = await getQuestion(id);
  if (!q) return NextResponse.json({ error: "找不到這題" }, { status: 404 });
  return NextResponse.json({ question: q });
}

const EDITABLE = ["subject", "topic", "questionType", "questionText", "note", "mastered"] as const;

const isRecord = (v: unknown): v is Record<string, Partial<Box>> => typeof v === "object" && v !== null;

export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/questions/[id]">) {
  const { id } = await ctx.params;
  const q = await getQuestion(id);
  if (!q) return NextResponse.json({ error: "找不到這題" }, { status: 404 });

  const body = (await req.json()) as Record<string, unknown>;
  const updated = { ...q };
  for (const key of EDITABLE) {
    if (!(key in body)) continue;
    if (key === "mastered") updated.mastered = Boolean(body.mastered);
    else updated[key] = String(body[key] ?? "").trim();
  }
  // 只改選項文字，不增減選項：正確答案和選項的圖都是用索引對應的
  if (Array.isArray(body.options) && body.options.length === q.options.length) {
    updated.options = body.options.map((o) => String(o ?? "").trim());
  }
  if (Array.isArray(body.correctOptions)) {
    updated.correctOptions = [...new Set(body.correctOptions.map(Number))]
      .filter((i) => Number.isInteger(i) && i >= 0 && i < updated.options.length)
      .sort((a, b) => a - b);
  }
  // 刪掉不要的圖：傳來的是所有要隱藏的圖的索引
  if (Array.isArray(body.hiddenFigures) && q.figures) {
    updated.figures = withHidden(q.figures, body.hiddenFigures);
  }
  if (Array.isArray(body.hiddenExplanationFigures) && q.explanationPhoto) {
    updated.explanationPhoto = {
      ...q.explanationPhoto,
      figures: withHidden(q.explanationPhoto.figures, body.hiddenExplanationFigures),
    };
  }
  // 重新框選的圖：{ 圖的索引: 新範圍 }
  if (isRecord(body.figureBoxes) && updated.figures) {
    updated.figures = withBoxes(updated.figures, body.figureBoxes);
  }
  if (isRecord(body.explanationFigureBoxes) && updated.explanationPhoto) {
    updated.explanationPhoto = {
      ...updated.explanationPhoto,
      figures: withBoxes(updated.explanationPhoto.figures, body.explanationFigureBoxes),
    };
  }
  if ("projectId" in body) updated.projectId = body.projectId ? String(body.projectId) : null;
  if (typeof body.multipleAnswers === "boolean") updated.multipleAnswers = body.multipleAnswers;
  if (typeof body.answerText === "string") updated.answerText = body.answerText.trim();
  if (typeof body.explanation === "string") updated.explanation = body.explanation.trim();
  // 答案改了但詳解沒有跟著改，就標記詳解是舊的；自己改寫詳解則視為已更新。
  // 自己拍的詳解本來就不是依照系統的答案寫的，改答案不影響它
  if ((updated.explanation ?? "") !== (q.explanation ?? "")) updated.explanationStale = false;
  else if (updated.explanation && !updated.explanationPhoto && !isSameAnswer(q, updated)) updated.explanationStale = true;
  // 詳解被清空時，照片和附圖也一起拿掉
  const removedPhoto = updated.explanation ? undefined : q.explanationPhoto;
  if (removedPhoto) delete updated.explanationPhoto;
  if (isVariantOutdated(q, updated)) {
    delete updated.variant;
    delete updated.pastVariant;
  }
  await saveQuestion(updated);
  if (removedPhoto) await deleteImage(removedPhoto.imageUrl);
  return NextResponse.json({ question: updated });
}

export async function DELETE(_req: NextRequest, ctx: RouteContext<"/api/questions/[id]">) {
  const { id } = await ctx.params;
  const q = await getQuestion(id);
  if (!q) return NextResponse.json({ error: "找不到這題" }, { status: 404 });
  await deleteQuestion(q);
  await Promise.all([q.imageUrl, q.explanationPhoto?.imageUrl].map((url) => url && deleteImage(url)));
  return NextResponse.json({ ok: true });
}
