import { NextRequest, NextResponse } from "next/server";
import { getQuestion } from "@/lib/store";
import { readImage } from "@/lib/blob";
import { reviewWorking } from "@/lib/recognize";
import { hasAnswer } from "@/lib/review-logic";
import { readUpload } from "@/lib/upload";
import { variantQuestion } from "@/lib/variant";

export const maxDuration = 120;

/**
 * 看學生手寫的解題過程有沒有問題。只回傳講解，不存檔，也不影響批改結果。
 * 表單欄位：image（筆跡和題目畫成的圖）、answer（學生交出的答案）、variant（做類似題時的 createdAt）、
 * figuresMissing（圖裡少了題目的附圖，要另外附上原照片）。
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/questions/[id]/working">) {
  const { id } = await ctx.params;
  const form = await req.formData();
  const upload = await readUpload(form.get("image"));
  if ("error" in upload) return NextResponse.json({ error: upload.error }, { status: upload.status });
  const saved = await getQuestion(id);
  const variant = form.get("variant");
  const q = saved && variant ? variantQuestion(saved, String(variant)) : saved;
  if (!saved || !q) return NextResponse.json({ error: "找不到這題" }, { status: 404 });
  if (!hasAnswer(q)) return NextResponse.json({ error: "這題還沒有正確答案" }, { status: 400 });

  try {
    const photo = form.get("figuresMissing") ? await readImage(saved) : undefined;
    return NextResponse.json(await reviewWorking(q, upload, String(form.get("answer") ?? ""), photo));
  } catch (err) {
    console.error("看解題過程失敗", id, err);
    return NextResponse.json({ error: "沒有看成解題過程" }, { status: 500 });
  }
}
