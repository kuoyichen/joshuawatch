"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { QuestionDetail } from "@/components/QuestionDetail";

function View() {
  const id = useSearchParams().get("id");
  if (!id) return <p className="text-slate-500">找不到這題</p>;
  return <QuestionDetail key={id} id={id} />;
}

/** 題目詳細頁（/questions/view?id=…），給不能用動態路徑的 GitHub Pages 備用版。 */
export default function QuestionViewPage() {
  return (
    <Suspense fallback={<p className="text-slate-500">載入中…</p>}>
      <View />
    </Suspense>
  );
}
