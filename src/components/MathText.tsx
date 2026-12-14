import katex from "katex";
import { Fragment } from "react";

type Part = { kind: "text"; value: string } | { kind: "math"; value: string; display: boolean };

// 辨識結果中的數學式用 $...$、$$...$$、\(...\)、\[...\] 包住；其他文字（含中文）照原樣顯示
const MATH_RE = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$((?:\\\$|[^$\n])+?)\$/g;

export function splitMath(text: string): Part[] {
  const parts: Part[] = [];
  let last = 0;
  for (const m of text.matchAll(MATH_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) parts.push({ kind: "text", value: text.slice(last, idx) });
    const display = m[1] !== undefined || m[2] !== undefined;
    parts.push({ kind: "math", value: (m[1] ?? m[2] ?? m[3] ?? m[4]).trim(), display });
    last = idx + m[0].length;
  }
  if (last < text.length) parts.push({ kind: "text", value: text.slice(last) });
  return parts;
}

function render(tex: string, display: boolean): string | null {
  try {
    return katex.renderToString(tex, { displayMode: display, throwOnError: true, strict: "ignore", output: "html" });
  } catch {
    return null;
  }
}

/** 顯示可能含 LaTeX 的文字；沒有數學式時就是普通文字 */
export function MathText({ text }: { text: string | null | undefined }) {
  if (!text) return null;
  const parts = splitMath(text);
  return (
    <>
      {parts.map((p, i) => {
        if (p.kind === "text") return <Fragment key={i}>{p.value}</Fragment>;
        const html = render(p.value, p.display);
        // 無法解析的式子就保留原文，避免整段消失
        if (html === null) return <Fragment key={i}>{p.display ? `$$${p.value}$$` : `$${p.value}$`}</Fragment>;
        return p.display ? (
          <span key={i} className="block my-2 overflow-x-auto" dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <span key={i} dangerouslySetInnerHTML={{ __html: html }} />
        );
      })}
    </>
  );
}
