import { after, NextRequest, NextResponse } from "next/server";
import { normalizeFigures, recognizeQuestion } from "@/lib/recognize";
import { listQuestions, saveQuestion } from "@/lib/store";
import { putImage } from "@/lib/blob";
import { ensureAnswer } from "@/lib/ensure-answer";
import type { WrongQuestion } from "@/lib/types";

export const maxDuration = 120;

const ALLOWED = ["image/jpeg", "image/png", "image/webp"] as const;
type Allowed = (typeof ALLOWED)[number];

export async function GET() {
  try {
    const questions = await listQuestions();
    return NextResponse.json({ questions });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "讀取失敗" },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const image = form.get("image");
  const subjectHint = String(form.get("subject") ?? "").trim();
  const note = String(form.get("note") ?? "").trim();
  const projectId = String(form.get("projectId") ?? "").trim() || null;

  if (!(image instanceof File) || image.size === 0) {
    return NextResponse.json({ error: "請提供題目圖片" }, { status: 400 });
  }
  const mediaType = (image.type || "image/jpeg") as Allowed;
  if (!ALLOWED.includes(mediaType)) {
    return NextResponse.json({ error: "只支援 JPEG、PNG、WebP 圖片" }, { status: 400 });
  }
  if (image.size > 4 * 1024 * 1024) {
    return NextResponse.json({ error: "圖片太大（上限 4MB）" }, { status: 413 });
  }

  const bytes = Buffer.from(await image.arrayBuffer());
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const ext = mediaType === "image/png" ? "png" : mediaType === "image/webp" ? "webp" : "jpg";

  const base64 = bytes.toString("base64");
  try {
    const [blob, rec] = await Promise.all([
      putImage(`wrong-questions/${createdAt.slice(0, 10)}/${id}.${ext}`, bytes, mediaType),
      recognizeQuestion(base64, mediaType, { subject: subjectHint, note }),
    ]);

    const q: WrongQuestion = {
      id,
      createdAt,
      imagePathname: blob.pathname,
      imageUrl: blob.url,
      imageAccess: blob.access,
      subject: subjectHint || rec.subject,
      topic: rec.topic,
      questionType: rec.questionType,
      questionText: rec.questionText,
      options: rec.options,
      keyConcepts: rec.keyConcepts,
      figures: normalizeFigures(rec.figures),
      multipleAnswers: rec.multipleAnswers,
      note,
      projectId,
      reviewCount: 0,
      correctCount: 0,
      lastReviewedAt: null,
      lastResult: null,
      mastered: false,
      stage: 0,
      nextReviewAt: createdAt, // 第 0 天：當天訂正
    };
    await saveQuestion(q);
    // 先回傳辨識結果，解題在背景進行；若背景沒完成，第一次作答時會再補解
    after(() => ensureAnswer(q, { base64, mediaType }).catch((err) => console.error("背景解題失敗", err)));
    return NextResponse.json({ question: q }, { status: 201 });
  } catch (err) {
    console.error("建立錯題失敗", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "建立錯題失敗" },
      { status: 500 },
    );
  }
}
