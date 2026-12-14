import { NextRequest, NextResponse } from "next/server";
import { getQuestion, saveQuestion, withReview } from "@/lib/store";
import { ensureAnswer } from "@/lib/ensure-answer";
import { gradeTextAnswer } from "@/lib/recognize";

export const maxDuration = 120;

const normalize = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .replace(/[。．.，,]$/, "")
    .toLowerCase();

/**
 * 提交作答並批改：
 * - 選擇題：送 { selected: number[] }，與正確選項完全相同才算對
 * - 非選擇題：送 { text: string }，先直接比對，不同時再請 Claude 判斷是否等價
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/questions/[id]/answer">) {
  const { id } = await ctx.params;
  const found = await getQuestion(id);
  if (!found) return NextResponse.json({ error: "找不到這題" }, { status: 404 });

  const body = (await req.json()) as { selected?: unknown; text?: unknown };

  try {
    const q = await ensureAnswer(found);
    let correct: boolean;
    let feedback = "";

    if (q.options.length > 0) {
      if (!Array.isArray(body.selected) || body.selected.length === 0) {
        return NextResponse.json({ error: "請至少選一個選項" }, { status: 400 });
      }
      const picked = [...new Set(body.selected.map(Number))].sort((a, b) => a - b);
      const answer = q.correctOptions ?? [];
      correct = picked.length === answer.length && picked.every((v, i) => v === answer[i]);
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

    const updated = withReview(q, correct);
    await saveQuestion(updated);
    return NextResponse.json({ correct, feedback, question: updated });
  } catch (err) {
    console.error("批改失敗", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "批改失敗" },
      { status: 500 },
    );
  }
}
