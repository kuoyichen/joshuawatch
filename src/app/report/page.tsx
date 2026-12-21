"use client";

import Link from "next/link";
import { useQuestions } from "@/lib/question-cache";
import { useTodayEntries } from "@/lib/review-session";
import { DailyReport } from "@/components/DailyReport";

export default function ReportPage() {
  const { questions, error } = useQuestions();
  const session = useTodayEntries(questions);

  return (
    <div className="space-y-6 pt-6">
      {error && <p className="text-sm text-rose-600">{error}</p>}
      {session.length === 0 ? (
        <div className="py-16 text-center space-y-4">
          <p>今天還沒有複習紀錄。</p>
          <Link href="/review" className="inline-block px-4 py-2 rounded-xl bg-slate-900 text-white">
            開始複習
          </Link>
        </div>
      ) : (
        questions && <DailyReport entries={session} questions={questions} />
      )}
      <Link href="/" className="block text-center text-sm text-slate-500 pb-6">
        回首頁
      </Link>
    </div>
  );
}
