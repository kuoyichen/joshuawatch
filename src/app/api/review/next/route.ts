import { NextRequest, NextResponse } from "next/server";
import { listQuestions, pickForReview } from "@/lib/store";
import { isDue } from "@/lib/schedule";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const subject = sp.get("subject") || undefined;
  const mode = sp.get("mode") === "all" ? "all" : "due";
  const all = await listQuestions();
  const question = pickForReview(all, { subject, excludeId: sp.get("exclude") || undefined, mode });
  const inSubject = all.filter((q) => !subject || q.subject === subject);
  return NextResponse.json({
    question,
    due: inSubject.filter((q) => isDue(q)).length,
    remaining: inSubject.filter((q) => !q.mastered).length,
    total: all.length,
  });
}
