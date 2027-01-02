"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { INK_COLORS, INK_WIDTH, fingerDraws, getInk, hitsStroke, setInk, strokePath, useInk, type Point } from "@/lib/ink";

interface Stroke {
  id: number;
  color: string;
  width: number;
  pts: Point[]; // 相對於題目區塊左上角
  /** 筆跡跟著下筆處的那一段內容走：上面展開照片或詳解時，記號不會錯位。 */
  anchor: HTMLElement;
  anchorTop: number;
  shift: number;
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
}

const TAP_SLOP = 7;
const ERASER_RADIUS = 12;
const CONTROLS = "a,button,summary,textarea,input,select,label";
const NO_INK = "nav,[data-no-ink]";
const MAX_UNDO = 100;

const place = (s: Stroke): Stroke =>
  s.anchor.isConnected ? { ...s, shift: s.anchor.offsetTop - s.anchorTop } : s;

/**
 * 整頁手寫筆記：放在題目區塊（position: relative）裡的最後面。
 * 觸控筆拖曳是寫字、輕點是按按鈕；手指照常捲動和點選。筆跡只留在畫面上，換題（元件卸載）就清空。
 */
export function Scratchpad() {
  const ink = useInk();
  const on = ink.on === true;
  const penColor = INK_COLORS.find((c) => c.id === ink.tool)?.hex ?? INK_COLORS[0].hex;
  const finger = on && fingerDraws(ink);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [past, setPast] = useState<Stroke[][]>([]);
  const [sizing, setSizing] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const liveRef = useRef<SVGPathElement>(null);
  const strokesRef = useRef(strokes);

  function commit(next: Stroke[]) {
    const before = strokesRef.current;
    strokesRef.current = next;
    setStrokes(next);
    setPast((p) => [...p, before].slice(-MAX_UNDO));
  }

  function undo() {
    const prev = past.at(-1);
    if (!prev) return;
    strokesRef.current = prev.map(place);
    setStrokes(strokesRef.current);
    setPast(past.slice(0, -1));
  }

  // 內容高度改變（展開照片、出現詳解、圖片載入）時，重新對齊筆跡
  useEffect(() => {
    const host = svgRef.current!.parentElement!;
    const ro = new ResizeObserver(() => {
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
    let swallow: { id: number; until: number } | null = null;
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
      const blocks = [...host.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.offsetHeight > 0);
      return blocks.findLast((b) => b.offsetTop <= y) ?? host;
    };

    const drawLive = () => liveRef.current?.setAttribute("d", active && !active.erase ? strokePath(active.stroke.pts) : "");

    const eraseAt = (a: Active, p: Point) => {
      const left = strokesRef.current.filter((s) => !hitsStroke(s.pts, [p[0], p[1] - s.shift], ERASER_RADIUS + s.width / 2));
      if (left.length === strokesRef.current.length) return;
      if (a.erased) {
        // 同一次擦掉的算一步，復原時一起回來
        strokesRef.current = left;
        setStrokes(left);
      } else commit(left);
      a.erased = true;
    };

    const cancel = () => {
      active = null;
      drawLive();
    };

    const down = (e: PointerEvent) => {
      swallow = null; // 新的一次按下，不能吃掉它的點擊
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
      setSizing(false); // 開始寫就收起粗細調整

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
      const color = INK_COLORS.find((c) => c.id === p.tool)?.hex ?? INK_COLORS[0].hex;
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
        },
        control: target.closest<HTMLElement>(CONTROLS),
        start: [e.clientX, e.clientY],
        moved: false,
        erased: false,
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
          // 擦得快時取樣點很疏，中間也要補上
          const steps = Math.ceil(Math.hypot(pt[0] - lx, pt[1] - ly) / (ERASER_RADIUS / 2));
          for (let i = 1; i <= steps; i++) eraseAt(a, [lx + ((pt[0] - lx) * i) / steps, ly + ((pt[1] - ly) * i) / steps]);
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
      active = null;
      drawLive();
      // 下面會自己決定要不要按下去，瀏覽器接著送來的點擊就不用了
      swallow = { id: e.pointerId, until: performance.now() + 400 };

      if (a.erase) {
        if (!a.moved) eraseAt(a, a.stroke.pts[0]);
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
      // 被系統打斷時，已經寫出來的部分留著
      if (!a.erase && a.moved) commit([...strokesRef.current, place(a.stroke)]);
    };

    // 寫字的筆畫不要讓頁面跟著捲動；筆正在寫時，手掌碰到螢幕也不捲
    const touch = (e: TouchEvent) => {
      if ((e.target as Element).closest?.(NO_INK)) return;
      if ((active || scrolling) && e.cancelable) e.preventDefault();
    };

    const click = (e: MouseEvent) => {
      if (!e.isTrusted || !swallow || performance.now() > swallow.until) return;
      const id = (e as PointerEvent).pointerId;
      if (id !== undefined && id !== swallow.id) return;
      swallow = null;
      e.preventDefault();
      e.stopPropagation();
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
    document.addEventListener("click", click, opt);
    document.addEventListener("contextmenu", block, opt);
    document.addEventListener("dragstart", block, opt);
    return () => {
      ac.abort();
      clearTimeout(penTimer);
    };
  }, []);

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
          <path key={s.id} d={strokePath(s.pts)} stroke={s.color} strokeWidth={s.width} transform={s.shift ? `translate(0 ${s.shift})` : undefined} />
        ))}
        <path ref={liveRef} />
      </svg>
      {/* 題目下面多留一塊空白，當作計算紙 */}
      {on && <div className="h-[45vh]" />}
      {createPortal(
        <div
          data-no-ink
          className="fixed right-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 flex items-center rounded-full border border-slate-200 bg-white/95 p-1 shadow-sm select-none"
        >
          {on && sizing && (
            <div className="absolute right-0 bottom-full mb-2 flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
              <input
                type="range"
                aria-label="筆畫粗細"
                min={INK_WIDTH.min}
                max={INK_WIDTH.max}
                step={INK_WIDTH.step}
                value={ink.width}
                onChange={(e) => setInk({ width: Number(e.target.value) })}
                className="h-8 w-44 accent-slate-900"
              />
              <svg viewBox="0 0 48 24" className="h-6 w-12" fill="none" stroke={penColor} strokeWidth={ink.width} strokeLinecap="round" aria-hidden>
                <path d="M8 15C15 3 23 21 40 9" />
              </svg>
            </div>
          )}
          {on && (
            <>
              {INK_COLORS.map((c) => (
                <ToolButton key={c.id} label={c.label} active={ink.tool === c.id} onClick={() => setInk({ tool: c.id })}>
                  <span className="block h-5 w-5 rounded-full" style={{ background: c.hex }} />
                </ToolButton>
              ))}
              <ToolButton label="筆畫粗細" active={sizing} onClick={() => setSizing(!sizing)}>
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden>
                  <path d="M4 6h16" strokeWidth="1.2" />
                  <path d="M4 11.5h16" strokeWidth="2.6" />
                  <path d="M4 18h16" strokeWidth="4.5" />
                </svg>
              </ToolButton>
              <ToolButton label="橡皮擦" active={ink.tool === "eraser"} onClick={() => setInk({ tool: "eraser" })}>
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
                className={`h-10 rounded-full px-1.5 sm:px-2.5 text-xs whitespace-nowrap ${finger ? "bg-slate-100 text-slate-900" : "text-slate-400"}`}
              >
                手指寫
              </button>
            </>
          )}
          <ToolButton label={on ? "收起筆記" : "手寫筆記"} onClick={() => {
              setSizing(false);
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
