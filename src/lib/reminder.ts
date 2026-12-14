import { listQuestions } from "./store";
import { isDue, stageOf, STAGE_LABELS } from "./schedule";
import { sendToAll } from "./push";

/** 統計今天該複習的題目並推播提醒。沒有待複習的題目就不打擾。 */
export async function sendDailyReminder(force = false) {
  const due = (await listQuestions()).filter((q) => isDue(q));
  if (due.length === 0 && !force) return { due: 0, sent: 0, removed: 0 };

  const byStage = new Map<string, number>();
  for (const q of due) {
    const label = STAGE_LABELS[Math.min(stageOf(q), STAGE_LABELS.length - 1)];
    byStage.set(label, (byStage.get(label) ?? 0) + 1);
  }
  const detail = [...byStage.entries()].map(([k, n]) => `${k} ${n} 題`).join("、");

  const result = await sendToAll({
    title: due.length ? `📚 今天有 ${due.length} 題錯題要複習` : "📚 錯題本通知測試",
    body: due.length ? `${detail}。花幾分鐘把它們做完吧！` : "通知設定成功！之後到了複習日就會提醒你。",
    url: "/review",
    tag: "daily-review",
  });
  return { due: due.length, ...result };
}
