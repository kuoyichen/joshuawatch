import { listQuestions } from "./store";
import { isDue, stageOf, STAGE_LABELS } from "./schedule";
import { sendToAll } from "./push";

/** 依時段換一句提醒，讓一天多次的通知不會每次都一樣。 */
function nudge(hour: number | undefined): string {
  if (hour === undefined) return "花幾分鐘把它們做完吧！";
  if (hour < 11) return "早上頭腦最清楚，先做幾題吧！";
  if (hour < 14) return "趁休息時間做一兩題吧！";
  if (hour < 18) return "放學了，花幾分鐘把它們做完吧！";
  if (hour < 21) return "還沒複習的話，現在是好時機！";
  return "睡前最後提醒：今天的錯題還沒做完喔！";
}

/**
 * 統計今天還沒複習的到期題目並推播提醒。
 * 一天會在多個時段呼叫；已經複習完（沒有到期題目）就不打擾。
 */
export async function sendDailyReminder(force = false, hour?: number) {
  const due = (await listQuestions()).filter((q) => isDue(q));
  if (due.length === 0 && !force) return { due: 0, sent: 0, removed: 0, results: {} };

  const byStage = new Map<string, number>();
  for (const q of due) {
    const label = STAGE_LABELS[Math.min(stageOf(q), STAGE_LABELS.length - 1)];
    byStage.set(label, (byStage.get(label) ?? 0) + 1);
  }
  const detail = [...byStage.entries()].map(([k, n]) => `${k} ${n} 題`).join("、");

  const result = await sendToAll({
    title: due.length ? `還有 ${due.length} 題錯題要複習` : "錯題本通知測試",
    body: due.length ? `${detail}。${nudge(hour)}` : "通知設定成功！之後到了複習日就會在你選的時段提醒你。",
    url: "/review",
    tag: "daily-review",
  });
  return { due: due.length, ...result };
}
