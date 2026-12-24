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

// ── 舊資料裡沒包 $ 的純文字數學式（x_1、2^x、log_2 x）自動轉成 LaTeX ──
const FUNCS = new Set(["log", "ln", "sin", "cos", "tan", "cot", "sec", "csc", "exp"]);
// 可能是數學式的一段 ASCII 字元（遇到中文、全形標點就斷開）
const RUN_RE = /[A-Za-z0-9_^{}()\[\]+\-*/=.,<>|'\\ ]+/g;
// 真的有下標／次方／對數才轉，避免一般英文或數字被改成斜體
const TRIGGER_RE = /[A-Za-z0-9)}]\s*[_^]\s*[A-Za-z0-9({-]|\b(?:log|ln)\s*[_(]/;

/** 一個「字」裡只要出現兩個字母以上的英文單字（函數名稱除外）就不算數學 */
function mathyWord(w: string) {
  for (const m of w.matchAll(/[A-Za-z]{2,}/g)) if (!FUNCS.has(m[0].replace(/^\\/, ""))) return false;
  return true;
}

function toTex(s: string) {
  return s
    .replace(/(^|[^\\A-Za-z])(log|ln|sin|cos|tan|cot|sec|csc|exp)(?![A-Za-z])/g, "$1\\$2")
    .replace(/([_^])\s*(\d{2,})/g, "$1{$2}")
    .replace(/([_^])\s*-\s*([A-Za-z0-9]+)/g, "$1{-$2}");
}

type Seg = { kind: "text"; value: string } | { kind: "auto"; value: string };

export function autoMath(text: string): Seg[] {
  if (!TRIGGER_RE.test(text)) return [{ kind: "text", value: text }];
  const out: Seg[] = [];
  let last = 0;
  for (const m of text.matchAll(RUN_RE)) {
    const start = m.index ?? 0;
    // 用空白切成「字」，連續的數學字組成一個式子
    const words = m[0].split(/( +)/);
    let pos = start;
    let groupStart = -1;
    let groupEnd = -1;
    const flush = () => {
      if (groupStart < 0) return;
      let a = groupStart;
      let b = groupEnd;
      // 去掉頭尾的空白與標點
      while (a < b && /[ ,.]/.test(text[a])) a++;
      while (b > a && /[ ,.]/.test(text[b - 1])) b--;
      const expr = text.slice(a, b);
      if (TRIGGER_RE.test(expr)) {
        if (a > last) out.push({ kind: "text", value: text.slice(last, a) });
        out.push({ kind: "auto", value: expr });
        last = b;
      }
      groupStart = -1;
    };
    for (const w of words) {
      const isSpace = /^ +$/.test(w);
      if (isSpace || w === "") {
        // 空白：留在式子裡，等下一個字決定
      } else if (mathyWord(w)) {
        if (groupStart < 0) groupStart = pos;
        groupEnd = pos + w.length;
      } else {
        flush();
      }
      pos += w.length;
    }
    flush();
  }
  if (last < text.length) out.push({ kind: "text", value: text.slice(last) });
  return out;
}

function PlainText({ text }: { text: string }) {
  const segs = autoMath(text);
  if (segs.length === 1 && segs[0].kind === "text") return <>{text}</>;
  return (
    <>
      {segs.map((s, i) => {
        if (s.kind === "text") return <Fragment key={i}>{s.value}</Fragment>;
        const html = render(toTex(s.value), false);
        return html === null ? <Fragment key={i}>{s.value}</Fragment> : <span key={i} dangerouslySetInnerHTML={{ __html: html }} />;
      })}
    </>
  );
}

function render(tex: string, display: boolean): string | null {
  try {
    return katex.renderToString(tex, { displayMode: display, throwOnError: true, strict: "ignore", output: "html" });
  } catch {
    return null;
  }
}

/** 文字裡有沒有會顯示成數學式的部分 */
export function hasMath(text: string): boolean {
  return splitMath(text).some((p) => p.kind === "math" || autoMath(p.value).some((s) => s.kind === "auto"));
}

/** 顯示可能含 LaTeX 的文字；沒有數學式時就是普通文字 */
export function MathText({ text }: { text: string | null | undefined }) {
  if (!text) return null;
  const parts = splitMath(text);
  return (
    <>
      {parts.map((p, i) => {
        if (p.kind === "text") return <PlainText key={i} text={p.value} />;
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
