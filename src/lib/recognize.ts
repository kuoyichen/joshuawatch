import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

const RecognitionSchema = z.object({
  subject: z
    .string()
    .describe("科目，使用繁體中文，例如：國語、數學、英文、自然、社會、物理、化學、生物、地理、歷史、公民"),
  topic: z.string().describe("單元或主題，盡量具體，例如：分數的加減、一元二次方程式、現在完成式"),
  questionType: z
    .enum(["選擇題", "填充題", "計算題", "是非題", "簡答題", "申論題", "配合題", "其他"])
    .describe("題型"),
  questionText: z
    .string()
    .describe(
      "完整的題目文字（不含選項），保持原文語言。數學式用純文字或 LaTeX（以 $ 包起來）表示；若有圖形，用［圖：簡短描述］標示。不要包含學生的作答或老師的批改痕跡。",
    ),
  options: z.array(z.string()).describe("選擇題的選項，依序列出，例如 ['(A) 3', '(B) 5']；沒有選項則為空陣列"),
  keyConcepts: z.array(z.string()).describe("解這題需要的 1～4 個關鍵觀念，繁體中文"),
});

export type Recognition = z.infer<typeof RecognitionSchema>;

const SYSTEM_PROMPT = `你是協助學生整理錯題本的助手。使用者會給你一張從考卷上框選下來的題目照片。
請完整、逐字地辨識題目內容，並判斷它的科目、單元與題型。
- 只辨識題目本身；忽略學生寫的答案、塗改、打勾打叉與老師的紅筆批改。
- 若題目部分模糊或被切掉，盡力推測並在不確定處加上（？）。
- 分類用繁體中文（台灣用語）。同一科目的名稱請保持一致，例如一律用「數學」而不是「算數」。`;

let client: Anthropic | null = null;

export async function recognizeQuestion(
  imageBase64: string,
  mediaType: "image/jpeg" | "image/png" | "image/webp",
  hint?: { subject?: string; note?: string },
): Promise<Recognition> {
  // 兩者都有時優先使用 ANTHROPIC_AUTH_TOKEN（Bearer）
  const authToken = process.env.ANTHROPIC_AUTH_TOKEN;
  client ??= authToken ? new Anthropic({ authToken, apiKey: null }) : new Anthropic();

  const hintText = [
    hint?.subject ? `使用者指定的科目：${hint.subject}` : "",
    hint?.note ? `使用者備註：${hint.note}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const response = await client.beta.messages.parse({
    model: "claude-sonnet-5-5",
    max_tokens: 16000,
    // 拒答時由伺服器自動改用其他模型重試
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM_PROMPT,
    output_config: {
      effort: "medium",
      format: zodOutputFormat(RecognitionSchema),
    },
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

  if (response.stop_reason === "refusal") {
    throw new Error("模型拒絕處理這張圖片");
  }
  if (!response.parsed_output) {
    throw new Error("無法解析辨識結果");
  }
  return response.parsed_output;
}
