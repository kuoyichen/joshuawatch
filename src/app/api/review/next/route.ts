import { NextRequest, NextResponse } from "next/server";
import { listQuestions, pickForReview } from "@/lib/store";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const all = await listQuestions();
  const question = pickForReview(all, {
    subject: sp.get("subject") || undefined,
    excludeId: sp.get("exclude") || undefined,
    includeMastered: sp.get("all") === "1",
  });
  const remaining = all.filter(
    (q) => !q.mastered && (!sp.get("subject") || q.subject === sp.get("subject")),
  ).length;
  return NextResponse.json({ question, remaining, total: all.length });
}
