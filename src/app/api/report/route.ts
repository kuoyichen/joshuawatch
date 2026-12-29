import { NextRequest, NextResponse } from "next/server";
import { getQuestion } from "@/lib/store";
import { generateDailyReport } from "@/lib/recognize";
import { variantQuestion } from "@/lib/variant";

export const maxDuration = 120;

/** 每日複習成果報告：送 { items: [{ id, correct, answer }] }，回傳 AI 寫的觀念提醒與加固。 */
export async function POST(req: NextRequest) {
  const body = (await req.json()) as { items?: { id?: unknown; correct?: unknown; answer?: unknown; variant?: unknown }[] };
  const items = Array.isArray(body.items) ? body.items.slice(0, 60) : [];
  if (items.length === 0) return NextResponse.json({ error: "今天還沒有複習紀錄" }, { status: 400 });

  try {
    const found = await Promise.all(
      items.map(async (it) => {
        const saved = await getQuestion(String(it.id));
        if (!saved) return null;
        const q = (it.variant ? variantQuestion(saved, it.variant) : null) ?? saved;
        return {
          id: q.id,
          subject: q.subject,
          topic: q.topic,
          questionText: q.questionText,
          options: q.options,
          answerText:
            q.options.length && q.correctOptions?.length
              ? q.correctOptions.map((i) => q.options[i]).join("　")
              : (q.answerText ?? ""),
          explanation: q.explanationStale ? "" : (q.explanation ?? ""), // 依舊答案寫的詳解不能拿來當依據
          keyConcepts: q.keyConcepts,
          correct: Boolean(it.correct),
          studentAnswer: String(it.answer ?? "").slice(0, 2000),
        };
      }),
    );
    const list = found.filter((x) => x !== null);
    if (list.length === 0) return NextResponse.json({ error: "找不到今天複習的題目" }, { status: 404 });
    const report = await generateDailyReport(list);
    return NextResponse.json({ report });
  } catch (err) {
    console.error("產生成果報告失敗", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "產生成果報告失敗" }, { status: 500 });
  }
}
