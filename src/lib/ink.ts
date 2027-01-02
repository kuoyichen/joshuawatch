import { useSyncExternalStore } from "react";

export const INK_COLORS = [
  { id: "black", label: "黑筆", hex: "#0f172a" },
  { id: "blue", label: "藍筆", hex: "#2563eb" },
  { id: "red", label: "紅筆", hex: "#dc2626" },
] as const;

/** 筆畫粗細（像素）。 */
export const INK_WIDTH = { min: 1, max: 10, step: 0.5, initial: 2.5 };

/** 局部橡皮擦的直徑（像素）。 */
export const ERASER_SIZE = { min: 4, max: 40, step: 2, initial: 12 };

/** 調色盤的顏色：色相 0～360，飽和度、明度 0～1。 */
export interface Hsv {
  h: number;
  s: number;
  v: number;
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    const c = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, "0");
  };
  return `#${f(5)}${f(3)}${f(1)}`;
}

/** 手寫筆記的設定（筆跡本身不保存）。 */
export interface InkPrefs {
  /** 是否開啟手寫；null 表示還沒選過，觸控筆一碰到畫面就自動開啟。 */
  on: boolean | null;
  tool: (typeof INK_COLORS)[number]["id"] | "custom" | "eraser";
  /** 調色盤選的顏色。 */
  custom: Hsv;
  /** part：只擦掉碰到的地方；stroke：碰到就擦掉整筆。 */
  eraserMode: "part" | "stroke";
  eraserSize: number;
  width: number;
  /** 手指也能寫；null 表示還沒選過：沒用過觸控筆的裝置預設可以（有些筆會被當成手指）。 */
  finger: boolean | null;
  penSeen: boolean;
  /** 工具列拖到的位置：[往左, 往上] 各佔可移動範圍的比例（0～1，從右下角算起）；null 是預設位置。 */
  dock: Point | null;
}

const KEY = "wq:ink";
const DEFAULTS: InkPrefs = {
  on: null,
  tool: "black",
  custom: { h: 150, s: 0.85, v: 0.6 },
  eraserMode: "part",
  eraserSize: ERASER_SIZE.initial,
  width: INK_WIDTH.initial,
  finger: null,
  penSeen: false,
  dock: null,
};
let prefs: InkPrefs | null = null;
const listeners = new Set<() => void>();

export function getInk(): InkPrefs {
  if (prefs) return prefs;
  if (typeof window === "undefined") return DEFAULTS;
  try {
    prefs = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    prefs = DEFAULTS;
  }
  return prefs!;
}

export function setInk(patch: Partial<InkPrefs>) {
  prefs = { ...getInk(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // 存不了就只在這次有效
  }
  for (const l of listeners) l();
}

/** 目前筆的顏色（選橡皮擦時沿用黑色）。 */
export const penColor = (p: InkPrefs) =>
  p.tool === "custom" ? hsvToHex(p.custom) : (INK_COLORS.find((c) => c.id === p.tool)?.hex ?? INK_COLORS[0].hex);

export const fingerDraws = (p: InkPrefs) => p.finger ?? !p.penSeen;

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useInk() {
  return useSyncExternalStore(subscribe, getInk, () => DEFAULTS);
}

export type Point = readonly [number, number];

/** 把取樣點連成平滑的筆跡；只有一點時畫成圓點。 */
export function strokePath(pts: readonly Point[]): string {
  if (!pts.length) return "";
  const f = (n: number) => n.toFixed(1);
  const [x0, y0] = pts[0];
  if (pts.length === 1) return `M${f(x0)} ${f(y0)}l0.01 0`;
  let d = `M${f(x0)} ${f(y0)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    d += `Q${f(x)} ${f(y)} ${f((x + nx) / 2)} ${f((y + ny) / 2)}`;
  }
  const [xe, ye] = pts[pts.length - 1];
  return `${d}L${f(xe)} ${f(ye)}`;
}

/** 點 p 到筆跡的距離是否在 r 以內（橡皮擦用）。 */
export function hitsStroke(pts: readonly Point[], [px, py]: Point, r: number): boolean {
  return pts.some(([x, y], i) => {
    const [ax, ay] = pts[i - 1] ?? [x, y];
    const dx = x - ax;
    const dy = y - ay;
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
    return Math.hypot(px - ax - t * dx, py - ay - t * dy) <= r;
  });
}
