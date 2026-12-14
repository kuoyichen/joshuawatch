import type { WrongQuestion } from "@/lib/types";

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("zh-TW", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function Tags({ q }: { q: WrongQuestion }) {
  return (
    <div className="flex flex-wrap gap-1.5 text-xs">
      <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">{q.subject}</span>
      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">{q.topic}</span>
      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">{q.questionType}</span>
      {q.mastered && (
        <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">已精熟</span>
      )}
    </div>
  );
}

export function QuestionBody({
  q,
  showImage = true,
  showOptions = true,
}: {
  q: WrongQuestion;
  showImage?: boolean;
  showOptions?: boolean;
}) {
  return (
    <div className="space-y-3">
      <p className="whitespace-pre-wrap leading-relaxed text-[17px]">{q.questionText}</p>
      {showOptions && q.options.length > 0 && (
        <ul className="space-y-1">
          {q.options.map((o, i) => (
            <li key={i} className="px-3 py-2 rounded-lg bg-slate-100">
              {o}
            </li>
          ))}
        </ul>
      )}
      {showImage && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/questions/${q.id}/image`}
          alt="錯題原始照片"
          className="w-full rounded-lg border border-slate-200 bg-white"
        />
      )}
    </div>
  );
}
