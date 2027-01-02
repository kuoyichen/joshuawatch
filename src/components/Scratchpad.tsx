"use client";

import {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import {
  ERASER_SIZE,
  INK_COLORS,
  INK_WIDTH,
  fingerDraws,
  getInk,
  hitsStroke,
  hsvToHex,
  penColor,
  setInk,
  strokePath,
  useInk,
  type Point,
} from "@/lib/ink";
import { loadDraft, saveDraft, type SavedStroke } from "@/lib/draft";
import { snapshotInk, type InkSnapshot } from "@/lib/ink-snapshot";

interface Stroke {
  id: number;
  color: string;
  width: number;
  pts: Point[]; // 相對於題目區塊左上角
  /** 筆跡跟著下筆處的那一段內容走：上面展開照片或詳解時，記號不會錯位。 */
  anchor: HTMLElement;
  anchorTop: number;
  shift: number;
  /** 局部橡皮擦擦過的路線，和 pts 同一個座標；顯示時用遮罩挖掉。 */
  cuts: readonly Cut[];
}

interface Cut {
  pts: readonly Point[];
  size: number;
}

interface Active {
  id: number;
  erase: boolean;
  stroke: Stroke;
  /** 下筆的位置如果是按鈕之類的，沒有移動就當成按下去。 */
  control: HTMLElement | null;
  start: Point;
  moved: boolean;
  erased: boolean;
  /** 這一次局部擦除已經碰到的筆畫。 */
  cutting: Set<number>;
}

const TAP_SLOP = 7;
const STROKE_ERASER_RADIUS = 10;
const CONTROLS = "a,button,summary,textarea,input,select,label";
const NO_INK = "nav,[data-no-ink]";
const MAX_UNDO = 100;

/** 這一次放開已經處理過的指標：瀏覽器接著送來的點擊要吃掉，否則會按兩次。 */
let swallowId: number | null = null;
const resetSwallow = () => {
  swallowId = null; // 新的一次按下，不能吃掉它的點擊
};
const swallowClick = (e: MouseEvent) => {
  if (!e.isTrusted || !e.detail || swallowId === null) return; // 鍵盤按的 detail 是 0
  const id = (e as PointerEvent).pointerId;
  if (id !== undefined && id !== swallowId) return;
  swallowId = null;
  e.preventDefault();
  e.stopPropagation();
};

const place = (s: Stroke): Stroke =>
  s.anchor.isConnected ? { ...s, shift: s.anchor.offsetTop - s.anchorTop } : s;

/** p 這一點是不是已經被局部橡皮擦擦掉了（margin：要完全擦乾淨才算）。 */
const isCut = (s: Stroke, p: Point, margin = 0) => s.cuts.some((c) => hitsStroke(c.pts, p, c.size / 2 - margin));

/** 整筆都已經被擦乾淨。 */
const isGone = (s: Stroke) =>
  s.pts.every((p, i) => {
    const [x, y] = s.pts[i - 1] ?? p;
    return isCut(s, p, s.width / 2) && isCut(s, [(x + p[0]) / 2, (y + p[1]) / 2], s.width / 2);
  });

/** 題目區塊裡的每一段（不含畫筆跡的 svg）。 */
const blocksOf = (host: HTMLElement) => [...host.children].filter((c): c is HTMLElement => c instanceof HTMLElement);

function toSaved(strokes: Stroke[], host: HTMLElement): SavedStroke[] {
  const blocks = blocksOf(host);
  const round = (pts: readonly Point[]) => pts.map(([x, y]): Point => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
  return strokes.map((s) => ({
    color: s.color,
    width: s.width,
    pts: round(s.pts),
    cuts: s.cuts.map((c) => ({ ...c, pts: round(c.pts) })),
    block: blocks.indexOf(s.anchor),
    blockTop: s.anchorTop,
  }));
}

const fromSaved = (saved: SavedStroke[], host: HTMLElement): Stroke[] => {
  const blocks = blocksOf(host);
  return saved.map(({ block, blockTop, pts, ...s }, i) =>
    place({ ...s, id: i + 1, pts: [...pts], anchor: blocks[block] ?? host, anchorTop: blocks[block] ? blockTop : 0, shift: 0 }),
  );
};

export interface ScratchpadHandle {
  /** 把目前的筆跡連同題目畫成圖；什麼都沒寫就是 null。 */
  snapshot: () => Promise<InkSnapshot> | null;
}

/**
 * 整頁手寫筆記：放在題目區塊（position: relative）裡的最後面。
 * 觸控筆拖曳是寫字、輕點是按按鈕；手指照常捲動和點選。
 * 有 draftKey 時筆跡會暫存，同一題還沒交出答案前，跳過或切走再回來都還在；沒有就在換題（元件卸載）時清空。
 */
export function Scratchpad({ draftKey, ref }: { draftKey: string | null; ref?: Ref<ScratchpadHandle> }) {
  const ink = useInk();
  const on = ink.on === true;
  const finger = on && fingerDraws(ink);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [past, setPast] = useState<Stroke[][]>([]);
  const [panel, setPanel] = useState<"" | "width" | "eraser" | "color">("");
  const dock = useDock(ink.dock, () => setPanel(""));
  const svgRef = useRef<SVGSVGElement>(null);
  const liveRef = useRef<SVGPathElement>(null);
  const eraserRef = useRef<SVGCircleElement>(null);
  const strokesRef = useRef(strokes);
  const draftRef = useRef(draftKey);
  useEffect(() => {
    draftRef.current = draftKey;
  }, [draftKey]);

  useImperativeHandle(ref, () => ({
    snapshot: () => (strokesRef.current.length ? snapshotInk(svgRef.current!.parentElement!, strokesRef.current) : null),
  }));

  /** 每寫完或擦完一筆就暫存。 */
  const keep = useCallback(() => {
    const host = svgRef.current?.parentElement;
    if (host && draftRef.current) saveDraft(draftRef.current, { strokes: toSaved(strokesRef.current, host) });
  }, []);

  const commit = useCallback((next: Stroke[]) => {
    const before = strokesRef.current;
    strokesRef.current = next;
    setStrokes(next);
    setPast((p) => [...p, before].slice(-MAX_UNDO));
    keep();
  }, [keep]);

  function undo() {
    const prev = past.at(-1);
    if (!prev) return;
    strokesRef.current = prev.map(place);
    setStrokes(strokesRef.current);
    setPast(past.slice(0, -1));
    keep();
  }

  /** 選工具；有細項的工具（橡皮擦、調色盤）順便打開面板，再按一次收起來。 */
  function pickTool(tool: typeof ink.tool, next: "" | "eraser" | "color") {
    setInk({ tool });
    setPanel(panel === next ? "" : next);
  }

  // 內容高度改變（展開照片、出現詳解、圖片載入）時，重新對齊筆跡
  useEffect(() => {
    const host = svgRef.current!.parentElement!;
    let restored = false;
    const ro = new ResizeObserver(() => {
      if (!restored) {
        // 第一次排好版面時，把上次沒做完的筆跡放回來
        restored = true;
        if (!strokesRef.current.length) strokesRef.current = fromSaved(loadDraft(draftRef.current)?.strokes ?? [], host);
      }
      if (!strokesRef.current.length) return;
      strokesRef.current = strokesRef.current.map(place);
      setStrokes(strokesRef.current);
    });
    ro.observe(host);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("ink-on", on);
    root.classList.toggle("ink-finger", finger);
    return () => root.classList.remove("ink-on", "ink-finger", "ink-pen");
  }, [on, finger]);

  useEffect(() => {
    const host = svgRef.current!.parentElement!;
    const root = document.documentElement;
    let active: Active | null = null;
    let lastStroke = { at: -Infinity, x: 0, y: 0 };
    // 「手指也能寫」時，兩指用來捲動
    const fingers = new Map<number, number>();
    let scrolling = false;

    // 筆靠近時先不讓瀏覽器捲動；筆離開或停下來後，恢復手指捲動
    let penTimer = 0;
    const penNear = (e: PointerEvent) => {
      if (e.pointerType !== "pen" || getInk().on === false) return;
      root.classList.add("ink-pen");
      clearTimeout(penTimer);
      penTimer = window.setTimeout(penGone, 300);
    };
    const penGone = () => {
      clearTimeout(penTimer);
      if (active) penTimer = window.setTimeout(penGone, 300);
      else root.classList.remove("ink-pen");
    };
    const leave = (e: PointerEvent) => {
      if (e.pointerType === "pen") penGone();
    };

    const toLocal = (e: PointerEvent): Point => {
      const r = host.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };

    /** 下筆處所在的那一段內容（題目、選項、空白處…）。 */
    const anchorAt = (y: number) => {
      const blocks = blocksOf(host).filter((b) => b.offsetHeight > 0);
      return blocks.findLast((b) => b.offsetTop <= y) ?? host;
    };

    const drawLive = () => liveRef.current?.setAttribute("d", active && !active.erase ? strokePath(active.stroke.pts) : "");

    /** 橡皮擦從 from 移到 to，把經過的地方擦掉。 */
    const erase = (a: Active, from: Point, to: Point) => {
      const { eraserMode, eraserSize } = getInk();
      const part = eraserMode === "part";
      const radius = part ? eraserSize / 2 : STROKE_ERASER_RADIUS;
      // 擦得快時取樣點很疏，中間也要補上
      const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / (radius / 2)));
      const path = Array.from({ length: steps + 1 }, (_, i): Point => [
        from[0] + ((to[0] - from[0]) * i) / steps,
        from[1] + ((to[1] - from[1]) * i) / steps,
      ]);
      const local = (s: Stroke, [x, y]: Point): Point => [x, y - s.shift];
      let changed = false;
      const next = strokesRef.current.flatMap((s) => {
        if (part && a.cutting.has(s.id)) {
          changed = true;
          const last = s.cuts[s.cuts.length - 1];
          return [{ ...s, cuts: [...s.cuts.slice(0, -1), { ...last, pts: [...last.pts, local(s, to)] }] }];
        }
        const hit = path.some((p) => {
          const q = local(s, p);
          // 整筆模式：已經局部擦掉、看不到的地方不算碰到
          return hitsStroke(s.pts, q, radius + s.width / 2) && (part || !isCut(s, q));
        });
        if (!hit) return [s];
        changed = true;
        if (!part) return [];
        a.cutting.add(s.id);
        return [{ ...s, cuts: [...s.cuts, { pts: [local(s, from), local(s, to)], size: eraserSize }] }];
      });
      if (!changed) return;
      if (a.erased) {
        // 同一次擦掉的算一步，復原時一起回來
        strokesRef.current = next;
        setStrokes(next);
      } else commit(next);
      a.erased = true;
    };

    /** 擦完後，丟掉已經完全看不到的筆畫。 */
    const sweep = (a: Active) => {
      if (!a.erased) return;
      const left = strokesRef.current.filter((s) => !a.cutting.has(s.id) || !isGone(s));
      if (left.length !== strokesRef.current.length) {
        strokesRef.current = left;
        setStrokes(left);
      }
      keep();
    };

    /** 擦的時候顯示橡皮擦的範圍。 */
    const showEraser = (p: Point | null) => {
      const c = eraserRef.current;
      if (!c) return;
      const { eraserMode, eraserSize } = getInk();
      c.setAttribute("r", String(p ? (eraserMode === "part" ? eraserSize / 2 : STROKE_ERASER_RADIUS) : 0));
      if (p) {
        c.setAttribute("cx", String(p[0]));
        c.setAttribute("cy", String(p[1]));
      }
    };

    const cancel = () => {
      active = null;
      drawLive();
      showEraser(null);
    };

    const down = (e: PointerEvent) => {
      if (e.pointerType === "pen") {
        const p = getInk();
        // 第一次用觸控筆：直接開啟手寫；之後手指改回捲動，手掌碰到也不會畫到
        if (!p.penSeen || p.finger) setInk({ penSeen: true, finger: null });
      }
      const target = e.target as Element;
      if (target.closest?.(NO_INK)) return;
      if (e.pointerType === "pen" && getInk().on === null) setInk({ on: true });
      const p = getInk();
      if (!p.on) return;
      if (active?.id === e.pointerId) cancel(); // 上一筆沒收到結束事件
      setPanel(""); // 開始寫就收起小面板

      if (e.pointerType === "touch") {
        if (!fingerDraws(p)) return;
        fingers.set(e.pointerId, e.clientY);
        if (fingers.size > 1) {
          cancel();
          scrolling = true;
          return;
        }
      }
      if (active || (e.pointerType === "mouse" && e.button !== 0)) return;
      if (e.clientX >= root.clientWidth) return; // 捲軸

      const at = toLocal(e);
      const anchor = anchorAt(at[1]);
      const color = penColor(p);
      active = {
        id: e.pointerId,
        // 有些筆的尾端或側鍵就是橡皮擦
        erase: p.tool === "eraser" || (e.buttons & 32) !== 0,
        stroke: {
          id: (strokesRef.current.at(-1)?.id ?? 0) + 1,
          color,
          width: p.width,
          pts: [at],
          anchor,
          anchorTop: anchor === host ? 0 : anchor.offsetTop,
          shift: 0,
          cuts: [],
        },
        control: target.closest<HTMLElement>(CONTROLS),
        start: [e.clientX, e.clientY],
        moved: false,
        erased: false,
        cutting: new Set(),
      };
      liveRef.current?.setAttribute("stroke", color);
      liveRef.current?.setAttribute("stroke-width", String(p.width));
    };

    const move = (e: PointerEvent) => {
      penNear(e);
      if (fingers.has(e.pointerId)) {
        const dy = e.clientY - fingers.get(e.pointerId)!;
        fingers.set(e.pointerId, e.clientY);
        if (scrolling) window.scrollBy(0, -dy / Math.max(1, fingers.size));
      }
      if (active?.id !== e.pointerId) return;
      const a = active;
      if (Math.hypot(e.clientX - a.start[0], e.clientY - a.start[1]) > TAP_SLOP) a.moved = true;
      const events = e.getCoalescedEvents?.() ?? [];
      for (const ev of events.length ? events : [e]) {
        const pt = toLocal(ev);
        const [lx, ly] = a.stroke.pts[a.stroke.pts.length - 1];
        if (Math.hypot(pt[0] - lx, pt[1] - ly) >= 0.8) a.stroke.pts.push(pt);
        if (a.erase) {
          erase(a, [lx, ly], pt);
          showEraser(pt);
        }
      }
      // 在按鈕上還看不出是要按還是要寫，先不畫
      if (a.moved || !a.control) drawLive();
    };

    const up = (e: PointerEvent) => {
      fingers.delete(e.pointerId);
      if (!fingers.size) scrolling = false;
      if (active?.id !== e.pointerId) return;
      const a = active;
      cancel();
      // 下面會自己決定要不要按下去，瀏覽器接著送來的點擊就不用了
      swallowId = e.pointerId;

      if (a.erase) {
        if (!a.moved) erase(a, a.stroke.pts[0], a.stroke.pts[0]);
        sweep(a);
        if (a.erased || a.moved) return;
      }
      // 剛寫完字、緊接著在旁邊點一下，是小數點或「i」的點，不是要按按鈕
      const dotting =
        performance.now() - lastStroke.at < 400 && Math.hypot(e.clientX - lastStroke.x, e.clientY - lastStroke.y) < 60;
      if (a.control && !a.moved && (a.erase || !dotting)) {
        if (!a.control.isConnected) return;
        if (a.control.matches("textarea,input,select")) a.control.focus();
        else a.control.click();
        return;
      }
      if (a.erase) return;
      lastStroke = { at: performance.now(), x: e.clientX, y: e.clientY };
      commit([...strokesRef.current, place(a.stroke)]);
    };

    const pointerCancel = (e: PointerEvent) => {
      fingers.delete(e.pointerId);
      if (!fingers.size) scrolling = false;
      if (active?.id !== e.pointerId) return;
      const a = active;
      cancel();
      sweep(a);
      // 被系統打斷時，已經寫出來的部分留著
      if (!a.erase && a.moved) commit([...strokesRef.current, place(a.stroke)]);
    };

    // 寫字的筆畫不要讓頁面跟著捲動；筆正在寫時，手掌碰到螢幕也不捲
    const touch = (e: TouchEvent) => {
      if ((e.target as Element).closest?.(NO_INK)) return;
      if ((active || scrolling) && e.cancelable) e.preventDefault();
    };

    // 長按選單、拖曳圖片或連結，都會打斷正在寫的筆畫
    const block = (e: Event) => {
      if (active) e.preventDefault();
    };


    const ac = new AbortController();
    const opt = { capture: true, signal: ac.signal };
    document.addEventListener("pointerdown", down, opt);
    document.addEventListener("pointermove", move, opt);
    document.addEventListener("pointerup", up, opt);
    document.addEventListener("pointercancel", pointerCancel, opt);
    document.addEventListener("pointerover", penNear, opt);
    root.addEventListener("pointerleave", leave, { signal: ac.signal });
    document.addEventListener("touchstart", touch, { ...opt, passive: false });
    document.addEventListener("touchmove", touch, { ...opt, passive: false });
    // 這兩個不移除（重複加也只有一份）：按「跳過」時這個元件會先消失，點擊才送到
    document.addEventListener("pointerdown", resetSwallow, true);
    document.addEventListener("click", swallowClick, true);
    document.addEventListener("contextmenu", block, opt);
    document.addEventListener("dragstart", block, opt);
    return () => {
      ac.abort();
      clearTimeout(penTimer);
    };
  }, [commit, keep]);

  return (
    <>
      <svg
        ref={svgRef}
        className={`absolute left-0 top-0 z-[5] h-px w-px overflow-visible pointer-events-none ${on ? "" : "invisible"}`}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        {strokes.map((s) => (
          <StrokeShape key={s.id} s={s} />
        ))}
        <path ref={liveRef} />
        <circle ref={eraserRef} r="0" fill="#ffffff" fillOpacity="0.5" stroke="#64748b" strokeWidth="1" />
      </svg>
      {/* 題目下面多留一塊空白，當作計算紙 */}
      {on && <div className="h-[45vh]" />}
      {createPortal(
        <div
          data-no-ink
          {...dock}
          // 平板右邊有空白：直排放在旁邊，不擋到選項；手機橫排在選單上面。拖過以後改用 useDock 算的位置
          className={`group/bar w-max md:flex-col fixed right-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 flex items-center border border-slate-200 bg-white/95 p-1 shadow-sm select-none touch-none ${on ? "rounded-3xl pt-4" : "rounded-full"}`}
        >
          {on && <span className="absolute left-1/2 top-1.5 h-1 w-6 -translate-x-1/2 rounded-full bg-slate-300" aria-hidden />}
          {on && panel && (
            <div
              data-panel
              // 工具列在左邊時面板開在右邊，在最上面時開在下面
              className="absolute right-0 bottom-full mb-2 max-md:group-data-[top]/bar:bottom-auto max-md:group-data-[top]/bar:top-full max-md:group-data-[top]/bar:mt-2 md:right-full md:bottom-0 md:mr-2 md:mb-0 md:group-data-[left]/bar:right-auto md:group-data-[left]/bar:left-full md:group-data-[left]/bar:ml-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              {panel === "width" && (
                <div className="flex items-center gap-3">
                  <Slider label="筆畫粗細" range={INK_WIDTH} value={ink.width} onChange={(width) => setInk({ width })} />
                  <svg viewBox="0 0 48 24" className="h-6 w-12" fill="none" stroke={penColor(ink)} strokeWidth={ink.width} strokeLinecap="round" aria-hidden>
                    <path d="M8 15C15 3 23 21 40 9" />
                  </svg>
                </div>
              )}
              {panel === "eraser" && (
                <div className="w-64 space-y-3">
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-sm">
                    {(["part", "stroke"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={ink.eraserMode === m}
                        onClick={() => setInk({ eraserMode: m })}
                        className={`rounded-lg py-2 ${ink.eraserMode === m ? "bg-white shadow-sm" : "text-slate-500"}`}
                      >
                        {m === "part" ? "局部擦除" : "整筆擦除"}
                      </button>
                    ))}
                  </div>
                  {ink.eraserMode === "part" ? (
                    <div className="flex items-center gap-3">
                      <Slider label="橡皮擦大小" range={ERASER_SIZE} value={ink.eraserSize} onChange={(eraserSize) => setInk({ eraserSize })} />
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center">
                        <span className="rounded-full border border-slate-500" style={{ width: ink.eraserSize, height: ink.eraserSize }} />
                      </span>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">碰到哪一筆，就擦掉那一整筆</p>
                  )}
                </div>
              )}
              {panel === "color" && <Palette />}
            </div>
          )}
          {on && (
            <>
              {INK_COLORS.map((c) => (
                <ToolButton key={c.id} label={c.label} active={ink.tool === c.id} onClick={() => pickTool(c.id, "")}>
                  <span className="block h-5 w-5 rounded-full" style={{ background: c.hex }} />
                </ToolButton>
              ))}
              <ToolButton label="調色盤" active={ink.tool === "custom"} onClick={() => pickTool("custom", "color")}>
                <span
                  className="flex h-6 w-6 items-center justify-center rounded-full"
                  style={{ background: "conic-gradient(#ef4444,#eab308,#22c55e,#06b6d4,#3b82f6,#d946ef,#ef4444)" }}
                >
                  <span className="block h-4 w-4 rounded-full border-2 border-white" style={{ background: hsvToHex(ink.custom) }} />
                </span>
              </ToolButton>
              <ToolButton label="筆畫粗細" active={panel === "width"} onClick={() => setPanel(panel === "width" ? "" : "width")}>
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden>
                  <path d="M4 6h16" strokeWidth="1.2" />
                  <path d="M4 11.5h16" strokeWidth="2.6" />
                  <path d="M4 18h16" strokeWidth="4.5" />
                </svg>
              </ToolButton>
              <ToolButton label="橡皮擦" active={ink.tool === "eraser"} onClick={() => pickTool("eraser", "eraser")}>
                <Icon d="m8 20-4.5-4.5a1.5 1.5 0 0 1 0-2L13 4a1.5 1.5 0 0 1 2 0l5 5a1.5 1.5 0 0 1 0 2l-9 9zM8 20h12M8.5 8.5l7 7" />
              </ToolButton>
              <ToolButton label="復原" disabled={!past.length} onClick={undo}>
                <Icon d="M8 5 4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-4" />
              </ToolButton>
              <ToolButton label="全部清除" disabled={!strokes.length} onClick={() => commit([])}>
                <Icon d="M4 7h16M10 4h4M6.5 7l1 13h9l1-13M10 11v5M14 11v5" />
              </ToolButton>
              <button
                type="button"
                aria-pressed={finger}
                onClick={() => setInk({ finger: !finger })}
                className={`h-10 rounded-full px-1.5 sm:px-2.5 text-xs whitespace-nowrap md:w-10 md:px-0 md:text-[11px] md:leading-tight md:whitespace-normal ${finger ? "bg-slate-100 text-slate-900" : "text-slate-400"}`}
              >
                手指<wbr />寫
              </button>
            </>
          )}
          <ToolButton label={on ? "收起筆記" : "手寫筆記"} onClick={() => {
              setPanel("");
              setInk({ on: !on });
            }}>
            <Icon d={on ? "M6 6l12 12M18 6 6 18" : "M4 20l1-4.5L16.5 4a1.5 1.5 0 0 1 2 0L20 5.5a1.5 1.5 0 0 1 0 2L8.5 19zM14.5 6l3.5 3.5"} />
          </ToolButton>
        </div>,
        document.body,
      )}
    </>
  );
}

const DOCK_MARGIN = 8;
const DOCK_SLOP = 8;

/** 工具列可以拖到喜歡的位置。位置以最後那顆開關鈕為準，收起或展開時開關鈕不會跑掉。 */
function useDock(pos: Point | null, onDrag: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; right: number; bottom: number; moved: boolean; pos: Point | null } | null>(null);
  const dragged = useRef(false);

  /** 開關鈕離右邊、下面最少多遠，以及還能往左、往上移多少。 */
  const range = (bar: HTMLElement) => {
    const { clientWidth, clientHeight } = document.documentElement;
    const toggle = bar.lastElementChild as HTMLElement;
    const bottom = (document.querySelector("nav")?.offsetHeight ?? 0) + DOCK_MARGIN; // 不蓋住下面的選單
    return {
      bottom,
      dx: Math.max(1, clientWidth - toggle.offsetWidth - 10 - 2 * DOCK_MARGIN),
      dy: Math.max(1, clientHeight - toggle.offsetHeight - 10 - bottom - DOCK_MARGIN),
    };
  };

  const place = useCallback((p: Point | null) => {
    const bar = ref.current;
    if (!bar) return;
    const { clientWidth, clientHeight } = document.documentElement;
    if (p) {
      const { bottom, dx, dy } = range(bar);
      // 整條都要留在畫面裡
      const fit = (want: number, min: number, max: number) => `${Math.max(min, Math.min(want, max))}px`;
      bar.style.right = fit(DOCK_MARGIN + p[0] * dx, DOCK_MARGIN, clientWidth - bar.offsetWidth - DOCK_MARGIN);
      bar.style.bottom = fit(bottom + p[1] * dy, bottom, clientHeight - bar.offsetHeight - DOCK_MARGIN);
    }
    const r = bar.getBoundingClientRect();
    bar.toggleAttribute("data-left", r.left + r.width / 2 < clientWidth / 2);
    bar.toggleAttribute("data-top", r.top + r.height / 2 < clientHeight / 2);
  }, []);

  // 展開、收起時大小會變，每次畫完都重新擺好
  useLayoutEffect(() => {
    if (!drag.current?.moved) place(pos);
  });
  useEffect(() => {
    const resize = () => place(getInk().dock);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [place]);

  const end = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (d?.id !== e.pointerId) return;
    drag.current = null;
    if (d.moved && d.pos) setInk({ dock: d.pos });
  };

  return {
    ref,
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (drag.current && drag.current.id !== e.pointerId && e.pointerType === "touch") return; // 第二根手指
      dragged.current = false;
      drag.current = null;
      if ((e.target as Element).closest("[data-panel]") || (e.pointerType === "mouse" && e.button !== 0)) return;
      (e.target as Element).setPointerCapture(e.pointerId); // 動得快、離開工具列也跟得上
      const r = e.currentTarget.getBoundingClientRect();
      const { clientWidth, clientHeight } = document.documentElement;
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, right: clientWidth - r.right, bottom: clientHeight - r.bottom, moved: false, pos: null };
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (d?.id !== e.pointerId) return;
      const x = e.clientX - d.x;
      const y = e.clientY - d.y;
      if (!d.moved) {
        if (Math.hypot(x, y) <= DOCK_SLOP) return;
        d.moved = dragged.current = true;
        onDrag();
      }
      const { bottom, dx, dy } = range(e.currentTarget);
      const part = (n: number) => Math.max(0, Math.min(1, n));
      d.pos = [part((d.right - x - DOCK_MARGIN) / dx), part((d.bottom - y - bottom) / dy)];
      place(d.pos);
    },
    onPointerUp: end,
    onPointerCancel: end,
    // 從按鈕上開始拖時，放開不算按下那顆按鈕（鍵盤按的 detail 是 0）
    onClickCapture: (e: ReactMouseEvent) => {
      if (!dragged.current || !e.detail) return;
      dragged.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}

const StrokeShape = memo(function StrokeShape({ s }: { s: Stroke }) {
  const path = (
    <path
      d={strokePath(s.pts)}
      stroke={s.color}
      strokeWidth={s.width}
      mask={s.cuts.length ? `url(#ink-cut-${s.id})` : undefined}
    />
  );
  if (!s.cuts.length) return <g transform={`translate(0 ${s.shift})`}>{path}</g>;
  const xs = s.pts.map((p) => p[0]);
  const ys = s.pts.map((p) => p[1]);
  const x = Math.min(...xs) - s.width;
  const y = Math.min(...ys) - s.width;
  const box = { x, y, width: Math.max(...xs) + s.width - x, height: Math.max(...ys) + s.width - y };
  return (
    <g transform={`translate(0 ${s.shift})`}>
      <mask id={`ink-cut-${s.id}`} maskUnits="userSpaceOnUse" {...box}>
        <rect {...box} fill="#fff" />
        {s.cuts.map((c, i) => (
          <path key={i} d={strokePath(c.pts)} stroke="#000" strokeWidth={c.size} />
        ))}
      </mask>
      {path}
    </g>
  );
});

function Slider({
  label,
  range,
  value,
  onChange,
}: {
  label: string;
  range: { min: number; max: number; step: number };
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <input
      type="range"
      aria-label={label}
      min={range.min}
      max={range.max}
      step={range.step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="h-8 w-44 accent-slate-900"
    />
  );
}

/** 調色盤常用色（色相、飽和度、明度）。 */
const SWATCHES = [
  [0, 0.75, 0.94],
  [25, 0.9, 0.95],
  [45, 0.95, 0.92],
  [140, 0.8, 0.65],
  [185, 0.9, 0.7],
  [215, 0.75, 0.96],
  [265, 0.65, 0.9],
  [330, 0.7, 0.92],
] as const;

/** 自選筆的顏色：方塊選深淺濃淡，下面的色條選色調。 */
function Palette() {
  const { custom } = useInk();
  const set = (patch: Partial<typeof custom>) => setInk({ tool: "custom", custom: { ...getInk().custom, ...patch } });

  /** 按住拖曳時，回報在元件裡的位置（0～1）。 */
  const drag = (on: (x: number, y: number) => void) => {
    const at = (e: ReactPointerEvent<HTMLElement>) => {
      const r = e.currentTarget.getBoundingClientRect();
      const clamp = (n: number) => Math.max(0, Math.min(1, n));
      on(clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height));
    };
    return {
      onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        at(e);
      },
      onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) at(e);
      },
    };
  };

  return (
    <div className="w-64 space-y-3">
      <div
        role="img"
        aria-label="深淺與濃淡"
        {...drag((x, y) => set({ s: x, v: 1 - y }))}
        className="relative h-36 touch-none rounded-lg"
        style={{
          background: `linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,transparent),${hsvToHex({ h: custom.h, s: 1, v: 1 })}`,
        }}
      >
        <Knob x={custom.s} y={1 - custom.v} color={hsvToHex(custom)} />
      </div>
      <div
        role="img"
        aria-label="色調"
        {...drag((x) => set({ h: Math.min(359, x * 360) }))}
        className="relative h-6 touch-none rounded-full"
        style={{ background: "linear-gradient(to right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)" }}
      >
        <Knob x={custom.h / 360} y={0.5} color={hsvToHex({ h: custom.h, s: 1, v: 1 })} />
      </div>
      <div className="flex justify-between">
        {SWATCHES.map(([h, s, v]) => (
          <button
            key={h}
            type="button"
            aria-label={`常用色 ${hsvToHex({ h, s, v })}`}
            onClick={() => set({ h, s, v })}
            className="h-7 w-7 rounded-full"
            style={{ background: hsvToHex({ h, s, v }) }}
          />
        ))}
      </div>
    </div>
  );
}

function Knob({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <span
      className="pointer-events-none absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white shadow"
      style={{ left: `${x * 100}%`, top: `${y * 100}%`, background: color }}
    />
  );
}

function ToolButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-10 w-8 sm:w-10 items-center justify-center rounded-full text-slate-700 disabled:text-slate-300 ${active ? "bg-slate-200" : ""}`}
    >
      {children}
    </button>
  );
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}
