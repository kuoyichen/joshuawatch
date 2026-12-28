import { dayKey } from "./schedule";

/** 一次上線練習：從第一題作答到最後一題作答，中間做了幾題。 */
export interface PracticeSession {
  start: number; // 時間戳（毫秒）
  end: number;
  count: number;
}

/** 超過這麼久沒有作答，下一題就算另一次練習。 */
const SESSION_GAP_MINUTES = 30;

/** 把每題的作答時間（由早到晚）分成一次一次的練習；跨過午夜（台灣時間）也分開，這樣每天的題數才加得對。 */
export function toSessions(times: number[]): PracticeSession[] {
  const sessions: PracticeSession[] = [];
  for (const t of times) {
    const last = sessions.at(-1);
    if (last && t - last.end <= SESSION_GAP_MINUTES * 60_000 && dayKey(t) === dayKey(last.end)) {
      last.end = t;
      last.count += 1;
    } else {
      sessions.push({ start: t, end: t, count: 1 });
    }
  }
  return sessions;
}
