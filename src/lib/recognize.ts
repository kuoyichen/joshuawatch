import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { labeledOption } from "./options";
import type { VariantContent, WrongQuestion } from "./types";

const MODEL = "claude-sonnet-5-5";

const MultipleAnswers = z
  .boolean()
  .describe("選擇題是否為多選題（可能有一個以上正確選項）；非選擇題為 false");

const AnswerFields = {
  multipleAnswers: MultipleAnswers,
  correctOptions: z
    .array(z.number().int())
    .describe("選擇題正確選項在 options 陣列中的索引（從 0 開始）；非選擇題為空陣列"),
  answerText: z
    .string()
    .describe("標準答案的文字。選擇題寫出正確選項（例如：(1)(4)）；非選擇題寫出最終答案，簡潔明確"),
  explanation: z.string().describe("簡要解題過程與解析，繁體中文，3～8 句"),
};

const FiguresField = z
  .array(
    z.object({
      label: z.string().describe("圖的名稱，例如「圖 10」；題目沒有編號就寫「圖」"),
      box: z
        .object({
          x: z.number().describe("圖左緣位置，0～1000（0 = 照片最左，1000 = 最右）"),
          y: z.number().describe("圖上緣位置，0～1000（0 = 照片最上，1000 = 最下）"),
          width: z.number().describe("圖的寬度，0～1000"),
          height: z.number().describe("圖的高度，0～1000"),
        })
        .describe("圖在照片中的範圍（以照片寬高為 1000 的比例座標），要完整包含整張圖、座標軸、標示與圖說"),
      option: z
        .number()
        .int()
        .describe("這張圖如果是某個選項自己的圖（例如每個選項各是一張座標圖），填該選項在 options 中的索引（從 0 開始）；題目本身的圖填 -1"),
    }),
  )
  .describe("題目中的圖、表、示意圖、座標圖等，包含各選項自己的圖（每個選項的圖分開標）；沒有圖則為空陣列");

const RecognitionSchema = z.object({
  subject: z
    .string()
    .describe("科目，使用繁體中文，例如：國語、數學、英文、自然、社會、物理、化學、生物、地理、歷史、公民"),
  topic: z.string().describe("單元或主題，盡量具體，例如：分數的加減、一元二次方程式、現在完成式"),
  questionType: z
    .enum(["選擇題", "填充題", "計算題", "是非題", "簡答題", "申論題", "配合題", "其他"])
    .describe("題型（單選與多選都算選擇題）"),
  questionText: z
    .string()
    .describe(
      "完整的題目文字（不含選項），保持原文語言。所有數學式（變數、下標、次方、對數、根號、分數等）一律用 LaTeX 並以 $ 包起來，例如 $x_1$、$2^x$、$\\log_2 x$、$\\sqrt{17}$，不要寫成 x_1、2^x、log_2 x 這種純文字；若有圖、表或示意圖，題目文字裡只用［圖 10］這種簡短標記表示位置（不要用文字描述圖的內容，圖會另外從照片截取顯示）。不要包含學生的作答或老師的批改痕跡。",
    ),
  options: z.array(z.string()).describe("選擇題的選項，依序列出，例如 ['(A) 3', '(B) 5']；數學式同樣用 $...$ 包起來的 LaTeX；沒有選項則為空陣列"),
  keyConcepts: z.array(z.string()).describe("解這題需要的 1～4 個關鍵觀念，繁體中文"),
  multipleAnswers: MultipleAnswers,
  figures: FiguresField,
});

export type Recognition = z.infer<typeof RecognitionSchema>;

const SolutionSchema = z.object(AnswerFields);
export type Solution = z.infer<typeof SolutionSchema>;

const SYSTEM_PROMPT = `你是協助學生整理錯題本的助手。使用者會給你一張從考卷上框選下來的題目照片。
請完整、逐字地辨識題目內容，判斷它的科目、單元與題型。（解題會另外進行，這裡不用解。）
- 題目文字只辨識題目本身；忽略學生寫的答案、塗改、打勾打叉。
- 題目若標示「多選題」或有多個正確選項，multipleAnswers 設為 true。
- 若題目部分模糊或被切掉，盡力推測並在不確定處加上（？）。
- 題目有圖（相圖、座標圖、幾何圖、實驗裝置、表格等）時，在 figures 標出每張圖在照片中的範圍，題目文字裡只放［圖 10］這類簡短標記。
- 若選項本身是圖（例如 (A)～(E) 各是一張座標圖），每個選項的圖各自標一個 figure，option 填該選項的索引；該選項文字寫成「(A) ［圖］」即可。
- 數學式一律寫成以 $ 包起來的 LaTeX（例如 $x_1+2x_2$、$y=\\log_2 x$、$y=2^x$），不要出現 x_1、2^x 這種純文字寫法。
- 分類用繁體中文（台灣用語）。同一科目的名稱請保持一致，例如一律用「數學」而不是「算數」。
- 題目附有文章（閱讀測驗、克漏字、題組的共同說明）時，questionText 先放文章、再放題目，中間空一行。文章照印刷的段落分段，段落之間空一行；同一段裡因版面寬度換行的地方直接接起來。
- 文章裡的空格保留印刷的題號，寫成「___20___」（前後各三個底線）。學生手寫在空格上或題號旁的答案不要填進去。`;

/** 照片是分段框選後接起來時，額外說明哪些要收錄。 */
const partsHint = (parts: number) => `這張照片是同一題的 ${parts} 段，由上到下拼接成的，段與段之間有空白；通常前面是文章（可能只有其中一段），最後是要練習的那一題。請合成一題：
- 只收錄要練習的那一題的題目和選項。框選邊緣若帶到上下其他題的題號、題目或選項，不要收錄。
- 文章只抄照片裡有的部分，不要補上沒框到的內容；跨段被切斷的句子直接接起來。
- 克漏字這類只有選項、沒有題目文字的題目，文章後面空一行，寫「第 20 格應填入哪一個？」（換成這一題的題號），讓學生知道問的是哪一格；文章裡其他題的空格照樣保留題號。`;

let client: Anthropic | null = null;

function anthropic(): Anthropic {
  // 兩者都有時優先使用 ANTHROPIC_AUTH_TOKEN（Bearer）
  const authToken = process.env.ANTHROPIC_AUTH_TOKEN;
  client ??= authToken ? new Anthropic({ authToken, apiKey: null }) : new Anthropic();
  return client;
}

export type ImageMediaType = "image/jpeg" | "image/png" | "image/webp";

function cleanOptions<T extends { correctOptions: number[] }>(r: T, optionCount: number): T {
  return {
    ...r,
    correctOptions: [...new Set(r.correctOptions)]
      .filter((i) => i >= 0 && i < optionCount)
      .sort((a, b) => a - b),
  };
}

/**
 * 辨識題目（不解題）。轉錄與分類不需要深入推理，用 low effort 讓使用者更快看到結果；
 * 解題另外用預設 effort 在背景進行（見 solveQuestion）。
 */
export async function recognizeQuestion(
  imageBase64: string,
  mediaType: ImageMediaType,
  hint?: { subject?: string; note?: string; parts?: number },
): Promise<Recognition> {
  const hintText = [
    hint?.subject ? `使用者指定的科目：${hint.subject}` : "",
    hint?.note ? `使用者備註：${hint.note}` : "",
    hint?.parts && hint.parts > 1 ? partsHint(hint.parts) : "",
  ]
    .filter(Boolean)
    .join("\n");

  const response = await anthropic().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    // 拒答時由伺服器自動改用其他模型重試
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM_PROMPT,
    output_config: { effort: "low", format: zodOutputFormat(RecognitionSchema) },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: imageBase64 } },
          { type: "text", text: `請辨識這道錯題並分類。${hintText ? `\n${hintText}` : ""}` },
        ],
      },
    ],
  });

  if (response.stop_reason === "refusal") throw new Error("模型拒絕處理這張圖片");
  if (!response.parsed_output) throw new Error("無法解析辨識結果");
  return response.parsed_output;
}

export type Figure = { label: string; box: { x: number; y: number; w: number; h: number }; option: number };

/** 把模型回傳的 0～1000 座標換成 0～1 的比例，並往外留一點邊、夾在照片範圍內。 */
export function normalizeFigures(
  raw: (Omit<z.infer<typeof FiguresField>[number], "option"> & { option?: number })[],
): Figure[] {
  return raw
    .map(({ label, box, option = -1 }) => {
      const PAD = 0.02;
      const x0 = Math.max(0, box.x / 1000 - PAD);
      const y0 = Math.max(0, box.y / 1000 - PAD);
      const x1 = Math.min(1, (box.x + box.width) / 1000 + PAD);
      const y1 = Math.min(1, (box.y + box.height) / 1000 + PAD);
      return { label, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, option: option >= 0 ? option : -1 };
    })
    .filter((f) => f.box.w > 0.03 && f.box.h > 0.03);
}

const ConceptSchema = z.object({
  subject: RecognitionSchema.shape.subject,
  topic: z.string().describe("所屬的章節或單元，例如：平面向量、三角函數、現在完成式"),
  title: z.string().describe("這個觀念的名稱，照講義上的標題寫，不含編號和年份標籤，例如「二階行列式及其性質」；沒有標題就取一個簡短貼切的名稱"),
  content: z
    .string()
    .describe("觀念的完整內容（不含標題），逐字照講義的文字，保留原本的分點編號，每一點換行；表格寫成 Markdown 表格"),
  figures: z
    .array(FiguresField.element.omit({ option: true }))
    .describe("觀念裡印刷的圖、示意圖、座標圖，以及格子裡有圖片的表格；文字表格不算；沒有圖則為空陣列"),
});

const CONCEPT_PROMPT = `你是協助學生整理讀書筆記的助手。使用者會給你一張從講義上框選下來的觀念重點照片。
請把這個觀念完整、逐字地轉成文字，並判斷它的科目與章節。
- 只收錄印刷的觀念內容，不要摘要、改寫或自己補充。
- 忽略學生手寫的字、圈線、底線、螢光筆痕跡，也忽略考試年份標籤、星號和頁碼。
- 框選範圍邊緣若帶到例題、練習題或其他觀念被切斷的片段，不要收錄。
- 若部分文字模糊或被切掉，盡力推測並在不確定處加上（？）。
- 表格（包含沒有框線、只用橫線或對齊排成欄列的）一律在原本的位置寫成 Markdown 表格，不要改寫成「甲：乙」這種條列文字，也不要放進 figures。
  - 每一列寫成一行，以 | 開頭和結尾；第一列是標題列，下一行是 | --- | --- | 分隔列。原表沒有標題列時，標題列的格子留空。
  - 欄列順序和每格文字照原表；格子裡要換行時用 <br>；合併的儲存格，把內容填進它涵蓋的每一格。表格前後各空一行。
- 有印刷的附圖（包含格子裡有圖片的表格）時，在 figures 標出每張圖的範圍，內容裡只在對應位置放［圖 1］這類簡短標記，不要用文字描述圖。公式和行列式不算圖，要轉成 LaTeX。
- 數學式一律寫成以 $ 包起來的 LaTeX，每個式子寫在同一行，例如 $\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix} = ad - bc$、$\\overrightarrow{AB}$。
- 用繁體中文（台灣用語）分類，同一科目的名稱保持一致，例如一律用「數學」；原文是英文等其他語言時，內容保持原文。`;

/** 辨識講義上的觀念，轉成文字並標出附圖的位置。 */
export async function recognizeConcept(
  imageBase64: string,
  mediaType: ImageMediaType,
  existing: { subject?: string; topics?: string[] } = {},
): Promise<z.infer<typeof ConceptSchema>> {
  const hintText = [
    existing.subject ? `使用者指定的科目：${existing.subject}` : "",
    existing.topics?.length ? `已經有的章節（屬於同一章時請用一樣的名稱）：${existing.topics.join("、")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const response = await anthropic().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: CONCEPT_PROMPT,
    output_config: { effort: "low", format: zodOutputFormat(ConceptSchema) },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: imageBase64 } },
          { type: "text", text: `請整理這個觀念。${hintText ? `\n${hintText}` : ""}` },
        ],
      },
    ],
  });

  if (response.stop_reason === "refusal") throw new Error("模型拒絕處理這張圖片");
  if (!response.parsed_output) throw new Error("無法解析辨識結果");
  return response.parsed_output;
}

/** 舊錯題補找圖：只回傳圖的位置，不重新辨識題目。 */
export async function detectFigures(
  image: { base64: string; mediaType: ImageMediaType },
  options: string[] = [],
): Promise<Figure[]> {
  const optionText = options.length
    ? `\n這題的選項（索引從 0 開始）：\n${options.map((o, i) => `${i}: ${o}`).join("\n")}\n選項本身是圖時，每個選項的圖分開標，option 填該選項的索引。`
    : "";
  const response = await anthropic().beta.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: "你負責在考卷題目照片中找出圖、表、示意圖、座標圖的位置，好讓程式把圖截下來放在題目旁邊。",
    output_config: { effort: "low", format: zodOutputFormat(z.object({ figures: FiguresField })) },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: image.mediaType, data: image.base64 } },
          { type: "text", text: `請標出這張照片裡每張圖的範圍；只有文字沒有圖就回傳空陣列。${optionText}` },
        ],
      },
    ],
  });
  if (!response.parsed_output) throw new Error("無法找出題目中的圖");
  return normalizeFigures(response.parsed_output.figures);
}

// 複習畫面沿用考卷上的選項順序和代號，詳解也用同一套代號
const OPTION_REFERENCE_RULE =
  "解析提到選項時，一律用題目給的原本代號（例如 (A)、(1)），第一次提到時附上選項內容，不要自己重新編號或調換順序。";

/** 替還沒有答案的錯題補上正確答案與解析（新增後在背景執行，舊錯題則在第一次作答時執行）。 */
export async function solveQuestion(q: {
  questionText: string;
  options: string[];
  image?: { base64: string; mediaType: ImageMediaType };
}): Promise<Solution> {
  const optionsText = q.options.length
    ? `\n選項（索引從 0 開始）：\n${q.options.map((o, i) => `${i}: ${labeledOption(o, i)}`).join("\n")}`
    : "\n（非選擇題）";
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (q.image) {
    content.push({
      type: "image",
      source: { type: "base64", media_type: q.image.mediaType, data: q.image.base64 },
    });
  }
  content.push({
    type: "text",
    text: `請解出這一題並給出正確答案與解析。照片僅供參考（上面學生的作答通常是錯的）。\n題目：${q.questionText}${optionsText}`,
  });

  const response = await anthropic().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: "你是細心的老師，負責替學生的錯題寫出正確答案與解析。請自己完整算過再作答，用繁體中文（台灣用語）。數學式一律寫成以 $ 包起來的 LaTeX（例如 $x_1$、$2^x$、$\\log_2 x$）。" +
      OPTION_REFERENCE_RULE,
    output_config: { format: zodOutputFormat(SolutionSchema) },
    messages: [{ role: "user", content }],
  });

  if (response.stop_reason === "refusal" || !response.parsed_output) {
    throw new Error("無法取得這題的答案");
  }
  return cleanOptions(response.parsed_output, q.options.length);
}

const ExplanationSchema = z.object({ explanation: AnswerFields.explanation });

/** 以已確定的正確答案（使用者可能改正過）重新寫詳解，不重新判斷答案。 */
export async function explainAnswer(
  q: { questionText: string; options: string[]; correctOptions?: number[]; answerText?: string },
  image?: { base64: string; mediaType: ImageMediaType },
): Promise<string> {
  const correct = q.correctOptions ?? [];
  const answer = q.options.length ? correct.map((i) => labeledOption(q.options[i], i)).join("\n") : (q.answerText ?? "");
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (image) {
    content.push({ type: "image", source: { type: "base64", media_type: image.mediaType, data: image.base64 } });
  }
  content.push({
    type: "text",
    text: [
      "請為這一題寫詳解。照片僅供參考（上面學生的作答通常是錯的）。",
      `題目：${q.questionText}`,
      q.options.length ? `選項：\n${q.options.map(labeledOption).join("\n")}` : "（非選擇題）",
      `已確認的正確答案：\n${answer}`,
    ].join("\n"),
  });

  const response = await anthropic().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system:
      "你是細心的老師，負責替學生的錯題寫詳解。題目附的正確答案是學生對照過解答後確認的，請以它為準，說明為什麼是這個答案；選擇題也說明其他選項為什麼不對。用繁體中文（台灣用語）。數學式一律寫成以 $ 包起來的 LaTeX（例如 $x_1$、$2^x$、$\\log_2 x$）。如果仔細推導後確實得不到這個答案，不要硬湊理由，請在詳解開頭提醒學生再核對一次答案，並說明你的推導。" +
      OPTION_REFERENCE_RULE,
    output_config: { format: zodOutputFormat(ExplanationSchema) },
    messages: [{ role: "user", content }],
  });

  const explanation = response.parsed_output?.explanation.trim();
  if (response.stop_reason === "refusal" || !explanation) throw new Error("無法產生這題的詳解");
  return explanation;
}

const ExplanationPhotoSchema = z.object({
  explanation: z
    .string()
    .describe("這一題的詳解全文，逐字照書上的文字，保留原本的分點與換行；照片裡沒有這一題的詳解則為空字串"),
  correctOptions: z
    .array(z.number().int())
    .describe("詳解寫明的正確選項在題目 options 中的索引（從 0 開始）；詳解沒有寫明答案、或非選擇題則為空陣列，不要自己解題推測"),
  figures: z
    .array(FiguresField.element.omit({ option: true }))
    .describe("詳解裡印刷的圖、表格、示意圖、座標圖等；沒有圖則為空陣列"),
});

/** 辨識使用者拍的詳解（解答本、考卷附的解析），照原文轉成文字，不改寫也不解題。 */
export async function recognizeExplanation(
  q: { questionText: string; options: string[] },
  image: { base64: string; mediaType: ImageMediaType },
): Promise<z.infer<typeof ExplanationPhotoSchema>> {
  const response = await anthropic().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: `你是協助學生整理錯題本的助手。使用者會給你一道題目，以及一張拍下這題詳解的照片。
請把這題的詳解完整、逐字地轉成文字。
- 照原文抄錄，不要摘要、改寫、補充或自己解題；就算你覺得詳解有誤也照抄。
- 照片裡若有其他題的詳解，只收錄這一題的；若照片裡只有題目、或明顯是別題的詳解，explanation 回傳空字串。
- 照片可能是同一題的幾個片段由上到下拼接成的（例如詳解跨欄或跨頁）。請依順序接成一份完整的詳解；後面的片段開頭沒有題號時，就是接續前一段。被換欄切斷的句子直接接起來。
- 不要收錄題目本身、頁碼、學生手寫的字和畫記。
- 若部分文字模糊或被切掉，盡力推測並在不確定處加上（？）。
- 有印刷的附圖或表格時，在 figures 標出每張圖的範圍，文字裡只在對應位置放［圖 1］這類簡短標記，不要用文字描述圖。公式不算圖，要轉成 LaTeX。
- 數學式一律寫成以 $ 包起來的 LaTeX，每個式子寫在同一行（例如 $x_1$、$2^x$、$\\frac{16}{5}$）。`,
    output_config: { effort: "low", format: zodOutputFormat(ExplanationPhotoSchema) },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: image.mediaType, data: image.base64 } },
          {
            type: "text",
            text: `請抄錄照片裡這一題的詳解。\n題目：${q.questionText}${
              q.options.length
                ? `\n選項（索引從 0 開始）：\n${q.options.map((o, i) => `${i}: ${labeledOption(o, i)}`).join("\n")}`
                : "\n（非選擇題）"
            }`,
          },
        ],
      },
    ],
  });

  if (response.stop_reason === "refusal") throw new Error("模型拒絕處理這張圖片");
  if (!response.parsed_output) throw new Error("無法解析辨識結果");
  return cleanOptions(response.parsed_output, q.options.length);
}

const VariantSchema = z.object({
  suitable: z.boolean().describe("能不能出一題觀念相同、答案確定無誤的類似題；沒有把握就填 false，其他欄位留空"),
  usesFigure: z.boolean().describe("新題是否沿用原題的圖；不需要看圖就能作答時為 false"),
  questionText: z.string().describe("新題的題目文字，不含選項"),
  options: z.array(z.string()).describe("新題的選項，數量和標號格式與原題相同；非選擇題為空陣列"),
  explanation: AnswerFields.explanation,
  multipleAnswers: MultipleAnswers,
  correctOptions: AnswerFields.correctOptions,
  answerText: AnswerFields.answerText,
});

/** 依錯題出一題類似題；不適合出時回傳 null。出好的題目要再用 checkVariant 驗算過才能給學生。 */
export async function createVariant(
  q: WrongQuestion,
  canUseFigure: boolean,
  image?: { base64: string; mediaType: ImageMediaType },
  previous?: Pick<VariantContent, "questionText" | "options"> | null,
): Promise<VariantContent | null> {
  const answer = q.options.length
    ? (q.correctOptions ?? []).map((i) => labeledOption(q.options[i], i)).join("\n")
    : (q.answerText ?? "");
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (image) {
    content.push({ type: "image", source: { type: "base64", media_type: image.mediaType, data: image.base64 } });
  }
  content.push({
    type: "text",
    text: [
      "請依這道錯題出一題類似題。照片是原題（上面學生的作答通常是錯的）。",
      `科目／單元：${q.subject}／${q.topic}`,
      q.keyConcepts.length ? `要考的觀念：${q.keyConcepts.join("、")}` : "",
      `原題：${q.questionText}`,
      q.options.length ? `選項：\n${q.options.map(labeledOption).join("\n")}` : "（非選擇題）",
      `原題的正確答案：\n${answer}`,
      q.explanation && !q.explanationStale ? `原題的解析：${q.explanation}` : "",
      previous
        ? `學生已經做過下面這題類似題，新題的數字、情境和答案都不能和它一樣：\n${[previous.questionText, ...previous.options.map(labeledOption)].join("\n")}`
        : "",
      canUseFigure
        ? "原題的圖可以原封不動地沿用。"
        : "這題沒有圖可以沿用，新題必須只靠文字就能作答，usesFigure 一律為 false。",
    ]
      .filter(Boolean)
      .join("\n"),
  });

  const response = await anthropic().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: `你是細心的老師，負責依學生的錯題出一題類似題，確認他真的懂觀念，而不是記得原題的答案。
- 考同一個觀念，難度、題型和選項數量與原題相同；換掉數字、情境或問法，讓答案和原題不同。
- 選項的標號格式照原題，正確選項的位置不要刻意和原題一樣；錯誤選項要對應學生常見的錯誤。原題是單選就只能有一個正確選項。
- 題目的條件要充足、不互相矛盾，答案只有一種。數字要合理，算得出乾淨的結果。
- 只用課本上確定的知識，不要杜撰史實、作者、文句出處、實驗數據或字詞用法。
- 新題要能單獨作答，不能提到「原題」或「上一題」。
- 圖只能原封不動地沿用，不能要求修改或另外畫圖。沿用時 usesFigure 設為 true，題目裡提到圖的名稱要和原題相同，圖上印的數字和條件不能與新題矛盾，並換一個問法。
- 不沿用圖時 usesFigure 設為 false，題目和選項都不能提到圖或表，需要的條件全部用文字寫清楚。
- 原題非看圖不可、又沒辦法換問法，或你沒有把握新題完全正確時，suitable 設為 false。
- 先完整算過一遍，確認答案後再填正確答案。
- 題目語言與原題相同，解析用繁體中文（台灣用語）。數學式一律寫成以 $ 包起來的 LaTeX（例如 $x_1$、$2^x$、$\\log_2 x$）。
- ${OPTION_REFERENCE_RULE}`,
    output_config: { format: zodOutputFormat(VariantSchema) },
    messages: [{ role: "user", content }],
  });

  if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error("無法產生類似題");
  const { suitable, ...variant } = cleanOptions(response.parsed_output, response.parsed_output.options.length);
  return suitable ? variant : null;
}

const VariantCheckSchema = z.object({
  problem: z
    .string()
    .describe("題目的問題，例如條件不足或矛盾、沒有正確選項、單選題有兩個選項都對、知識內容有誤；沒有問題則為空字串"),
  correctOptions: AnswerFields.correctOptions,
  answerText: AnswerFields.answerText,
});

/** 給審題用的題目內容：沿用原圖時附上照片。 */
function variantContent(
  v: VariantContent,
  image: { base64: string; mediaType: ImageMediaType } | undefined,
  extra = "",
): Anthropic.Beta.BetaContentBlockParam[] {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (image) {
    content.push({ type: "image", source: { type: "base64", media_type: image.mediaType, data: image.base64 } });
  }
  content.push({
    type: "text",
    text: [
      image ? "照片裡只有圖和這一題有關；照片上印的題目是另一題，學生的作答也不用理會。" : "",
      `題目：${v.questionText}`,
      v.options.length
        ? `${v.multipleAnswers ? "多選題" : "單選題"}，選項（索引從 0 開始）：\n${v.options.map((o, i) => `${i}: ${labeledOption(o, i)}`).join("\n")}`
        : "（非選擇題）",
      extra,
    ]
      .filter(Boolean)
      .join("\n"),
  });
  return content;
}

/** 獨立驗算類似題：不提供出題時的答案，自己重新解一次，並檢查題目本身有沒有問題。 */
export async function checkVariant(
  v: VariantContent,
  image?: { base64: string; mediaType: ImageMediaType },
): Promise<z.infer<typeof VariantCheckSchema>> {
  const response = await anthropic().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system:
      "你是嚴格的審題老師。這一題是別人剛出的，還沒有人檢查過，可能有錯。請自己從頭完整解一次，選擇題要逐一判斷每個選項，再檢查題目本身：條件是否充足、不矛盾，答案是否唯一，提到的知識是否正確，圖和文字是否相符。發現問題就寫在 problem，不要替題目找理由。",
    output_config: { format: zodOutputFormat(VariantCheckSchema) },
    messages: [{ role: "user", content: variantContent(v, image) }],
  });

  if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error("無法驗算類似題");
  const check = cleanOptions(response.parsed_output, v.options.length);
  return { ...check, problem: check.problem.trim() };
}

/** 檢查類似題的詳解有沒有寫錯；回傳錯誤的說明，沒有問題則為空字串。答案要先用 checkVariant 核對過。 */
export async function checkVariantExplanation(
  v: VariantContent,
  image?: { base64: string; mediaType: ImageMediaType },
): Promise<string> {
  const answer = v.options.length
    ? v.correctOptions.map((i) => labeledOption(v.options[i], i)).join("、")
    : v.answerText;
  const response = await anthropic().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system:
      "你是嚴格的審稿老師，負責檢查詳解會不會教錯學生。請逐句查核：每個計算步驟、每個選項對或錯的理由、提到的定義、用語和知識是否正確，推論能不能得到答案，選項代號有沒有對錯。只要有一處錯誤，或有你無法確定正確的知識，就寫在 problem。只是可以寫得更好、更詳細的地方不算問題。",
    output_config: {
      format: zodOutputFormat(
        z.object({ problem: z.string().describe("詳解哪裡有錯、正確的應該是什麼；沒有問題則為空字串") }),
      ),
    },
    messages: [{ role: "user", content: variantContent(v, image, `正確答案：${answer}\n要檢查的詳解：${v.explanation}`) }],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error("無法檢查類似題的詳解");
  return response.parsed_output.problem.trim();
}

const GradeSchema = z.object({
  correct: z.boolean().describe("學生的答案是否與標準答案等價"),
  feedback: z.string().describe("一兩句繁體中文回饋，說明對或錯在哪裡"),
});

/** 批改非選擇題：判斷學生答案與標準答案是否等價（例如 0.5 與 1/2）。 */
export async function gradeTextAnswer(q: {
  questionText: string;
  answerText: string;
  studentAnswer: string;
}): Promise<z.infer<typeof GradeSchema>> {
  const response = await anthropic().beta.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system:
      "你是公正的閱卷老師。判斷學生的答案在數學或意義上是否與標準答案等價。格式不同（例如分數與小數、是否帶單位、同義詞）但意思相同就算對；只要答案不完整或有錯就算錯。",
    output_config: { effort: "low", format: zodOutputFormat(GradeSchema) },
    messages: [
      {
        role: "user",
        content: `題目：${q.questionText}\n標準答案：${q.answerText}\n學生答案：${q.studentAnswer}`,
      },
    ],
  });
  if (!response.parsed_output) throw new Error("無法批改這個答案");
  return response.parsed_output;
}

const WorkingSchema = z.object({
  verdict: z
    .enum(["ok", "problem", "skip"])
    .describe("ok：過程看得懂而且沒有問題；problem：過程看得懂、有確定的錯誤或漏掉關鍵步驟；skip：沒有寫解題過程，或看不懂"),
  feedback: z
    .string()
    .describe("給學生的講解，繁體中文。ok 寫 1～2 句；problem 寫 3～8 句；skip 為空字串"),
});
export type WorkingReview = z.infer<typeof WorkingSchema>;

/** 看學生手寫的解題過程，有問題就順著他寫的內容教。沒寫過程或看不懂時 verdict 為 skip。 */
export async function reviewWorking(
  q: WrongQuestion,
  working: { base64: string; mediaType: ImageMediaType },
  studentAnswer: string,
  photo?: { base64: string; mediaType: ImageMediaType },
): Promise<WorkingReview> {
  const answer = q.options.length
    ? (q.correctOptions ?? []).map((i) => labeledOption(q.options[i], i)).join("\n")
    : (q.answerText ?? "");
  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    { type: "text", text: "學生的作答畫面：" },
    { type: "image", source: { type: "base64", media_type: working.mediaType, data: working.base64 } },
  ];
  if (photo) {
    content.push(
      { type: "text", text: "原題照片（只用來看題目的圖；照片上的手寫是以前的作答，不要拿來講評）：" },
      { type: "image", source: { type: "base64", media_type: photo.mediaType, data: photo.base64 } },
    );
  }
  content.push({
    type: "text",
    text: [
      `題目：${q.questionText}`,
      q.options.length ? `選項：\n${q.options.map(labeledOption).join("\n")}` : "（非選擇題）",
      `正確答案：\n${answer}`,
      `學生交出的答案：${studentAnswer || "（沒有）"}`,
      // 改過答案後還沒重寫的詳解，講的是舊答案，不能拿來參考
      q.explanation && !q.explanationStale ? `參考詳解：${q.explanation}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
  });

  const response = await anthropic().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: `你是一對一教學生的老師。學生在平板的題目頁面上用觸控筆寫了計算過程和記號，你要看他的解題過程有沒有問題。
作答畫面裡，淺灰色的印刷字是題目和選項，印刷的圖是題目附圖；其他用筆寫的、畫的才是學生的筆跡。
- 先自己解過一遍，再逐步對照學生寫的內容。附的正確答案是學生對照過解答的，以它為準；如果你推導的結果和它不同，沒有把握教對，verdict 填 skip。
- 學生只圈選項、畫底線、打勾、塗鴉，沒有寫出想法或計算時，verdict 填 skip。
- 字跡太潦草、看不出在算什麼，或沒有把握讀對時，也填 skip。不要猜，也不要把自己看錯的字當成學生的錯。
- 解法和參考詳解不同但正確，就算沒有問題。學生省略簡單的步驟也不算問題。
- 沒有問題時填 ok，簡短說出他哪一步做得好；如果過程對、交出的答案卻不對，填 problem，指出是在哪裡填錯或漏掉。
- 有問題時填 problem：先引用他寫的那一步，說明錯在哪裡、可能是怎麼想的，再從那一步接著帶他算到正確答案。不要丟開他的過程、從頭重寫一份詳解。
- 答案對但過程有錯，也要填 problem 提醒他。
- 直接對學生說「你」，語氣平實親切。用繁體中文（台灣用語），數學式一律寫成以 $ 包起來的 LaTeX。提到選項時用題目給的原本代號。`,
    output_config: { effort: "medium", format: zodOutputFormat(WorkingSchema) },
    messages: [{ role: "user", content }],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error("無法看這題的解題過程");
  const { verdict, feedback } = response.parsed_output;
  return verdict === "skip" || !feedback.trim() ? { verdict: "skip", feedback: "" } : { verdict, feedback: feedback.trim() };
}

const ReportSchema = z.object({
  overview: z.string().describe("今天複習的整體總結，2～3 句，語氣溫暖具體，點出最需要注意的地方"),
  toFix: z
    .array(
      z.object({
        id: z.string().describe("答錯那題的 id（照原樣填）"),
        misconception: z.string().describe("從學生選的／寫的答案推測他可能誤會的觀念，一句話，例如「你可能把…當成…」"),
        keyPoint: z.string().describe("正確的觀念重點，1～2 句，讓學生一看就懂"),
        tip: z.string().describe("下次遇到類似題目怎麼避免再錯，一句具體的小技巧或檢查步驟"),
      }),
    )
    .describe("每一題答錯的題目各一筆"),
  toReinforce: z
    .array(
      z.object({
        concept: z.string().describe("答對的題目用到的觀念名稱（相近的合併）"),
        point: z.string().describe("用一句話重述這個觀念的核心，幫助記牢"),
        extension: z.string().describe("一句延伸：容易混淆的地方、變化題型或相關公式，讓觀念更穩固"),
      }),
    )
    .describe("答對題目的觀念，1～6 筆"),
});
export type DailyReport = z.infer<typeof ReportSchema>;

/** 每日複習結束後的成果報告：對答錯的觀念重新提醒，並加固已答對的觀念。 */
export async function generateDailyReport(
  items: {
    id: string;
    subject: string;
    topic: string;
    questionText: string;
    options: string[];
    answerText: string;
    explanation: string;
    keyConcepts: string[];
    correct: boolean;
    studentAnswer: string;
  }[],
): Promise<DailyReport> {
  const body = items
    .map((q, n) =>
      [
        `### 第 ${n + 1} 題（id: ${q.id}）${q.correct ? "答對" : "答錯"}`,
        `科目／單元：${q.subject}／${q.topic}`,
        `題目：${q.questionText}`,
        q.options.length ? `選項：\n${q.options.map(labeledOption).join("\n")}` : "",
        `標準答案：${q.answerText}`,
        `學生作答：${q.studentAnswer || "（未記錄）"}`,
        q.explanation ? `解析：${q.explanation}` : "",
        q.keyConcepts.length ? `相關觀念：${q.keyConcepts.join("、")}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n");

  const response = await anthropic().beta.messages.parse({
    model: MODEL,
    max_tokens: 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system:
      "你是學生的家教老師。學生剛做完今天的錯題複習，請寫一份簡短的成果報告：答錯的題目要點出可能的錯誤觀念並重新提醒正確觀念；答對的題目要幫他把觀念再加固一次。用繁體中文（台灣用語），句子短、具體、不說空話。數學式一律寫成以 $ 包起來的 LaTeX（例如 $x_1$、$2^x$、$\\log_2 x$）。",
    output_config: { effort: "low", format: zodOutputFormat(ReportSchema) },
    messages: [{ role: "user", content: `今天複習了 ${items.length} 題：\n\n${body}` }],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error("無法產生成果報告");
  const ids = new Set(items.filter((q) => !q.correct).map((q) => q.id));
  const out = response.parsed_output;
  return { ...out, toFix: out.toFix.filter((x) => ids.has(x.id)) };
}
