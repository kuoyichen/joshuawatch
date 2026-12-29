import { after, NextRequest, NextResponse } from "next/server";
import { getQuestion, saveReviewed, withReview } from "@/lib/store";
import { ensureAnswer } from "@/lib/ensure-answer";
import { gradeTextAnswer } from "@/lib/recognize";
import { isChoiceCorrect, normalizeAnswer as normalize } from "@/lib/review-logic";
import { variantQuestion, withVariantUsed } from "@/lib/variant";
import { prepareVariant } from "@/lib/prepare-variants";

export const maxDuration = 300; // 批改後可能在背景準備下一題類似題

/**
 * 提交作答並批改：
 * - 選擇題：送 { selected: number[] }，與正確選項完全相同才算對
 * - 非選擇題：送 { text: string }，先直接比對，不同時再請 Claude 判斷是否等價
 * 做的是類似題時多送 variant（類似題的 createdAt），改用類似題的答案批改，結果一樣記在原題上
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/questions/[id]/answer">) {
  const { id } = await ctx.params;
  const found = await getQuestion(id);
  if (!found) return NextResponse.json({ error: "找不到這題" }, { status: 404 });

  const body = (await req.json()) as { selected?: unknown; text?: unknown; variant?: unknown };

  try {
    const saved = await ensureAnswer(found);
    const q = body.variant ? variantQuestion(saved) : saved;
    if (!q || (body.variant && saved.variant?.createdAt !== body.variant)) {
      return NextResponse.json({ error: "這題類似題已經換掉了，請重新整理" }, { status: 409 });
    }
    let correct: boolean;
    let feedback = "";

    if (q.options.length > 0) {
      if (!Array.isArray(body.selected) || body.selected.length === 0) {
        return NextResponse.json({ error: "請至少選一個選項" }, { status: 400 });
      }
      correct = isChoiceCorrect(q, body.selected.map(Number));
    } else {
      const text = String(body.text ?? "").trim();
      if (!text) return NextResponse.json({ error: "請填寫答案" }, { status: 400 });
      const key = q.answerText ?? "";
      if (normalize(text) === normalize(key)) {
        correct = true;
      } else {
        const g = await gradeTextAnswer({ questionText: q.questionText, answerText: key, studentAnswer: text });
        correct = g.correct;
        feedback = g.feedback;
      }
    }

    const reviewed = withReview(saved, correct);
    // 已精熟的題目，之前的類似題一定也做過了
    const updated = body.variant || saved.mastered ? withVariantUsed(reviewed) : reviewed;
    await saveReviewed(found, updated);
    // 還要再複習時，先在背景換一題新的類似題
    after(() => prepareVariant(updated).catch((err) => console.error("準備類似題失敗", id, err)));
    return NextResponse.json({ correct, feedback, question: updated });
  } catch (err) {
    console.error("批改失敗", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "批改失敗" },
      { status: 500 },
    );
  }
}
