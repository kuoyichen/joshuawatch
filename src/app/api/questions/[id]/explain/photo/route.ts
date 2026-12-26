import { NextRequest, NextResponse } from "next/server";
import { getQuestion, saveQuestion } from "@/lib/store";
import { deleteImage, putImage } from "@/lib/blob";
import { normalizeFigures, recognizeExplanation } from "@/lib/recognize";
import { hasAnswer } from "@/lib/review-logic";
import { serveImage } from "@/lib/serve-image";
import { readUpload } from "@/lib/upload";

export const maxDuration = 120;

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/questions/[id]/explain/photo">) {
  const { id } = await ctx.params;
  const photo = (await getQuestion(id))?.explanationPhoto;
  if (!photo) return NextResponse.json({ error: "這題沒有詳解照片" }, { status: 404 });
  return serveImage(photo);
}

/**
 * 用使用者拍的詳解換掉原本的詳解。只更新詳解，不會動到答案；
 * 詳解上寫的正確選項放在 correctOptions 回傳，和目前答案不同時由使用者決定要不要改。
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/questions/[id]/explain/photo">) {
  const { id } = await ctx.params;
  const upload = await readUpload((await req.formData()).get("image"));
  if ("error" in upload) return NextResponse.json({ error: upload.error }, { status: upload.status });
  const q = await getQuestion(id);
  if (!q) return NextResponse.json({ error: "找不到這題" }, { status: 404 });
  if (!hasAnswer(q)) return NextResponse.json({ error: "這題還沒有正確答案" }, { status: 400 });

  try {
    const rec = await recognizeExplanation(q, upload);
    const explanation = rec.explanation.trim();
    if (!explanation) {
      return NextResponse.json({ error: "照片裡找不到這題的詳解，請重新框選或再拍一次" }, { status: 422 });
    }
    const now = new Date().toISOString().slice(0, 10);
    const blob = await putImage(`explanations/${now}/${id}.${upload.ext}`, upload.bytes, upload.mediaType);

    // 辨識要花一點時間，存檔前重新讀一次，避免蓋掉期間的修改
    const latest = await getQuestion(id);
    if (!latest) {
      await deleteImage(blob.url);
      return NextResponse.json({ error: "找不到這題" }, { status: 404 });
    }
    const updated = {
      ...latest,
      explanation,
      explanationStale: false,
      explanationPhoto: {
        imageUrl: blob.url,
        imageAccess: blob.access,
        figures: normalizeFigures(rec.figures).map(({ label, box }) => ({ label, box })),
      },
    };
    await saveQuestion(updated);
    if (latest.explanationPhoto) await deleteImage(latest.explanationPhoto.imageUrl);
    return NextResponse.json({ question: updated, correctOptions: rec.correctOptions });
  } catch (err) {
    console.error("辨識詳解失敗", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "辨識詳解失敗" }, { status: 500 });
  }
}
