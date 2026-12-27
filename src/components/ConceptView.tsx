"use client";

import type { Concept } from "@/lib/types";
import { apiUrl } from "@/lib/site";
import { splitTables } from "@/lib/table";
import { MathText } from "@/components/MathText";
import { FigureCrop, hasFigureMark, shortenFigureText } from "@/components/QuestionFigures";

const CELL = "min-w-24 whitespace-pre-wrap py-2 pr-4 align-top last:pr-0";

export function conceptImageSrc(c: Concept) {
  return c.imageAccess === "public" ? c.imageUrl : apiUrl(`/api/concepts/${c.id}/image`);
}

/** 觀念內容：一般文字照原樣換行，表格畫成表格（太寬時可左右滑動）。 */
function ConceptContent({ text }: { text: string }) {
  return splitTables(text).map((b, i) =>
    b.kind === "text" ? (
      <p key={i} className="whitespace-pre-wrap leading-relaxed"><MathText text={b.value} /></p>
    ) : (
      <div key={i} className="overflow-x-auto">
        <table className="w-full text-left leading-relaxed">
          {b.header.some(Boolean) && (
            <thead>
              <tr className="border-b border-slate-300">
                {b.header.map((cell, j) => (
                  <th key={j} className={`${CELL} font-semibold`}><MathText text={cell} /></th>
                ))}
              </tr>
            </thead>
          )}
          <tbody className="divide-y divide-slate-100">
            {b.rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, j) => (
                  <td key={j} className={CELL}><MathText text={cell} /></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ),
  );
}

/** 觀念的標題、文字內容，以及從照片截下來的附圖。 */
export function ConceptBody({ c }: { c: Concept }) {
  const src = conceptImageSrc(c);
  return (
    <div className="space-y-3">
      <h4 className="text-[17px] font-semibold"><MathText text={c.title} /></h4>
      <ConceptContent text={shortenFigureText(c.content)} />
      {c.figures.map((f, i) => (
        <FigureCrop key={i} src={src} box={f.box} label={f.label} />
      ))}
      {/* 內容提到圖但沒找到圖的位置：直接附上整張照片 */}
      {c.figures.length === 0 && hasFigureMark(c.content) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="觀念照片" className="w-full rounded-lg border border-slate-100" />
      )}
      {c.note && <p className="text-sm text-slate-500">備註：{c.note}</p>}
    </div>
  );
}
