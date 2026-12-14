import { NextRequest, NextResponse } from "next/server";
import { listQuestions, pickForReview } from "@/lib/store";
import { isDue } from "@/lib/schedule";
import { inProject } from "@/lib/review-logic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const subject = sp.get("subject") || undefined;
  const project = sp.get("project") || undefined;
  const mode = sp.get("mode") === "all" ? "all" : "due";
  const all = await listQuestions();
  const question = pickForReview(all, { subject, project, excludeId: sp.get("exclude") || undefined, mode });
  const inSubject = all.filter((q) => (!subject || q.subject === subject) && inProject(q, project));
  return NextResponse.json({
    question,
    due: inSubject.filter((q) => isDue(q)).length,
    remaining: inSubject.filter((q) => !q.mastered).length,
    total: all.length,
  });
}
