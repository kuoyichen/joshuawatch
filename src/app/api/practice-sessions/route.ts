import { NextRequest, NextResponse } from "next/server";
import { addOldAnswers, getAnswerTimes } from "@/lib/store";
import { toSessions } from "@/lib/practice";

function failed(err: unknown) {
  console.error(err);
  return NextResponse.json({ error: err instanceof Error ? err.message : "讀取失敗" }, { status: 500 });
}

/** 每次上線練習的時段與題數，由早到晚。 */
export async function GET() {
  try {
    return NextResponse.json({ sessions: toSessions(await getAnswerTimes()) });
  } catch (err) {
    return failed(err);
  }
}

/** 補上手機還留著、這個功能上線前的作答時間：送 { answers: [{ id, at }] }，at 是 ISO 時間。 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { answers?: unknown };
  const answers = (Array.isArray(body.answers) ? body.answers : []).slice(0, 2000).flatMap((a) => {
    const t = Date.parse(String(a?.at));
    return typeof a?.id === "string" && a.id.length <= 64 && t > 0 ? [{ id: a.id as string, t }] : [];
  });
  try {
    await addOldAnswers(answers);
    return NextResponse.json({ sessions: toSessions(await getAnswerTimes()) });
  } catch (err) {
    return failed(err);
  }
}
