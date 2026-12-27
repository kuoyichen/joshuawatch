export type ContentBlock =
  | { kind: "text"; value: string }
  | { kind: "table"; header: string[]; rows: string[][] };

const ROW_RE = /^\s*\|.*\|\s*$/;
const SEPARATOR_RE = /^\s*\|(\s*:?-+:?\s*\|)+\s*$/;
// 數學式整段略過，裡面的 |（絕對值、行列式）不是欄位分隔；\| 是文字裡的直線
const TOKEN_RE = /\$\$.+?\$\$|\$(?:\\\$|[^$])+?\$|\\\||\||[^|$\\]+|[\s\S]/g;

function splitRow(line: string): string[] {
  const cells = [""];
  for (const [token] of line.trim().slice(1, -1).matchAll(TOKEN_RE)) {
    if (token === "|") cells.push("");
    else cells[cells.length - 1] += token === "\\|" ? "|" : token;
  }
  return cells.map((c) => c.trim().replace(/<br\s*\/?>/gi, "\n"));
}

/** 把觀念內容切成一般文字與 Markdown 表格（標題列下面要有 | --- | 分隔列才算表格）。 */
export function splitTables(content: string): ContentBlock[] {
  const lines = content.split(/\r?\n/);
  const blocks: ContentBlock[] = [];
  let text: string[] = [];
  const flushText = () => {
    // 表格前後的空行由版面間距處理
    const value = text.join("\n").replace(/^(\s*\n)+|\s+$/g, "");
    if (value) blocks.push({ kind: "text", value });
    text = [];
  };

  for (let i = 0; i < lines.length; i++) {
    if (!ROW_RE.test(lines[i]) || !SEPARATOR_RE.test(lines[i + 1] ?? "")) {
      text.push(lines[i]);
      continue;
    }
    flushText();
    const table = [splitRow(lines[i])];
    i += 2;
    while (i < lines.length && ROW_RE.test(lines[i])) table.push(splitRow(lines[i++]));
    i--;
    // 各列欄數不一致時補空格，內容才不會漏掉
    const width = Math.max(...table.map((r) => r.length));
    const [header, ...rows] = table.map((r) => [...r, ...Array<string>(width - r.length).fill("")]);
    blocks.push({ kind: "table", header, rows });
  }
  flushText();
  return blocks;
}
