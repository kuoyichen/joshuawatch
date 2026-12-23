"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import ReactCrop, { type PercentCrop } from "react-image-crop";

const MAX_ZOOM = 5;
const ZOOM_STEPS = [1, 1.5, 2, 3, 4, MAX_ZOOM];
const LOUPE_SIZE = 140; // 放大鏡邊長（px）
const LOUPE_SCALE = 2.2; // 放大鏡相對於目前畫面的倍率
const DRAG_THRESHOLD = 12; // 第一指移動超過這個距離就視為正在框選，不會被第二指打斷

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

interface Point {
  x: number;
  y: number;
}

interface Gesture {
  mode: "idle" | "crop" | "pinch";
  pointers: Map<number, Point>;
  cropPointer: number;
  start: Point;
  moved: boolean;
  before: PercentCrop | undefined; // 手指按下前的框，改成雙指縮放時要還原
  pinch: { zoom: number; dist: number; fx: number; fy: number };
}

interface Loupe {
  left: number;
  top: number;
  fx: number; // 手指在照片上的位置（0–1）
  fy: number;
  width: number; // 照片目前顯示的尺寸
  height: number;
}

function loupePosition(p: Point) {
  const above = p.y - LOUPE_SIZE - 40;
  // 上方空間不夠時改放到手指旁邊，避免被手指擋住
  const beside = p.x > window.innerWidth / 2 ? p.x - LOUPE_SIZE - 40 : p.x + 40;
  return {
    left: clamp(above >= 8 ? p.x - LOUPE_SIZE / 2 : beside, 8, window.innerWidth - LOUPE_SIZE - 8),
    top: Math.max(above, 8),
  };
}

/**
 * 在照片上框選。單指框選（拖曳時手指旁會出現放大鏡），雙指縮放與移動照片。
 * 換照片時請用 key 重新建立，縮放倍率才會歸零。
 */
export function PhotoCropper({
  src,
  crop,
  onChange,
  onLoad,
  imgRef,
  children,
}: {
  src: string;
  crop: PercentCrop | undefined;
  onChange: (crop: PercentCrop | undefined) => void;
  onLoad: () => void;
  imgRef: RefObject<HTMLImageElement | null>;
  children?: ReactNode; // 疊在照片上的標記，用百分比定位
}) {
  const viewRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [aspect, setAspect] = useState<number>();
  const [loupe, setLoupe] = useState<Loupe | null>(null);
  const zoomRef = useRef(1);
  const gesture = useRef<Gesture>({
    mode: "idle",
    pointers: new Map(),
    cropPointer: -1,
    start: { x: 0, y: 0 },
    moved: false,
    before: undefined,
    pinch: { zoom: 1, dist: 1, fx: 0, fy: 0 },
  });

  /** 縮放到 next 倍，並讓照片上的 (fx, fy) 停在可視範圍的 (vx, vy)。 */
  function zoomTo(next: number, fx: number, fy: number, vx: number, vy: number) {
    const view = viewRef.current;
    const content = contentRef.current;
    if (!view || !content) return;
    const z = clamp(next, 1, MAX_ZOOM);
    zoomRef.current = z;
    // 先直接改寬度，捲動位置才能在同一格畫面內算對
    content.style.width = `${z * 100}%`;
    view.scrollLeft = fx * content.offsetWidth - vx;
    view.scrollTop = fy * content.offsetHeight - vy;
    setZoom(z);
  }

  function stepZoom(dir: 1 | -1) {
    const view = viewRef.current;
    const content = contentRef.current;
    if (!view || !content) return;
    const z = zoomRef.current;
    const next =
      dir > 0 ? ZOOM_STEPS.find((s) => s > z + 0.01) : ZOOM_STEPS.findLast((s) => s < z - 0.01);
    if (!next) return;
    const vx = view.clientWidth / 2;
    const vy = view.clientHeight / 2;
    // 有框就以框為中心，否則以目前畫面中央為中心
    const hasCrop = crop && crop.width > 0 && crop.height > 0;
    const fx = hasCrop ? (crop.x + crop.width / 2) / 100 : (view.scrollLeft + vx) / content.offsetWidth;
    const fy = hasCrop ? (crop.y + crop.height / 2) / 100 : (view.scrollTop + vy) / content.offsetHeight;
    zoomTo(next, fx, fy, vx, vy);
  }

  function onPointerDownCapture(e: React.PointerEvent) {
    const g = gesture.current;
    const p = { x: e.clientX, y: e.clientY };
    g.pointers.set(e.pointerId, p);

    if (g.pointers.size === 1) {
      Object.assign(g, { mode: "crop", cropPointer: e.pointerId, start: p, moved: false, before: crop });
      return;
    }

    // 第二指之後都不交給框選元件
    e.stopPropagation();
    if (g.mode !== "crop" || g.moved) return;

    const [a, b] = [...g.pointers.values()];
    const rect = contentRef.current!.getBoundingClientRect();
    g.mode = "pinch";
    g.pinch = {
      zoom: zoomRef.current,
      dist: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1),
      fx: ((a.x + b.x) / 2 - rect.left) / rect.width,
      fy: ((a.y + b.y) / 2 - rect.top) / rect.height,
    };
    setLoupe(null);
    onChange(g.before);
  }

  useEffect(() => {
    const g = gesture.current;

    // 掛在 window 的 capture 階段，會比框選元件（掛在 document）先收到
    function onMove(e: PointerEvent) {
      if (!g.pointers.has(e.pointerId)) return;
      const p = { x: e.clientX, y: e.clientY };
      g.pointers.set(e.pointerId, p);

      if (g.mode === "crop" && e.pointerId === g.cropPointer) {
        if (Math.hypot(p.x - g.start.x, p.y - g.start.y) > DRAG_THRESHOLD) g.moved = true;
        const rect = contentRef.current!.getBoundingClientRect();
        setLoupe({
          ...loupePosition(p),
          fx: clamp((p.x - rect.left) / rect.width, 0, 1),
          fy: clamp((p.y - rect.top) / rect.height, 0, 1),
          width: rect.width,
          height: rect.height,
        });
        return;
      }

      e.stopPropagation();
      if (g.mode === "pinch" && g.pointers.size >= 2) {
        const [a, b] = [...g.pointers.values()];
        const view = viewRef.current!.getBoundingClientRect();
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        zoomTo(
          (g.pinch.zoom * dist) / g.pinch.dist,
          g.pinch.fx,
          g.pinch.fy,
          (a.x + b.x) / 2 - view.left,
          (a.y + b.y) / 2 - view.top,
        );
      }
    }

    function onUp(e: PointerEvent) {
      if (!g.pointers.delete(e.pointerId)) return;
      if (g.mode === "crop") {
        if (e.pointerId === g.cropPointer) {
          g.mode = "idle";
          setLoupe(null);
        } else {
          e.stopPropagation(); // 誤觸的手指離開，不要結束框選
        }
      }
      if (g.pointers.size === 0) g.mode = "idle";
    }

    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    return () => {
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
    };
  }, []);

  const zoomButton = "w-10 h-9 text-lg leading-none disabled:opacity-30";

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">雙指可放大、移動照片</p>
        <div className="flex items-center rounded-lg border border-slate-300 bg-white">
          <button type="button" aria-label="縮小照片" disabled={zoom <= 1} onClick={() => stepZoom(-1)} className={zoomButton}>
            −
          </button>
          <span className="w-10 text-center text-sm tabular-nums">{Number(zoom.toFixed(1))}×</span>
          <button type="button" aria-label="放大照片" disabled={zoom >= MAX_ZOOM} onClick={() => stepZoom(1)} className={zoomButton}>
            +
          </button>
        </div>
      </div>

      <div className="rounded-xl overflow-hidden border border-slate-300 bg-slate-200">
        <div
          ref={viewRef}
          data-testid="photo-view"
          onPointerDownCapture={onPointerDownCapture}
          className={`touch-none select-none ${zoom > 1 ? "overflow-auto" : "overflow-hidden"}`}
          style={{ aspectRatio: aspect, scrollbarWidth: "none" }}
        >
          <div ref={contentRef} style={{ width: `${zoom * 100}%` }}>
            <ReactCrop crop={crop} onChange={(_, pct) => onChange(pct)} style={{ display: "block" }}>
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  ref={imgRef}
                  src={src}
                  alt="考卷照片"
                  draggable={false}
                  onLoad={(e) => {
                    setAspect(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight);
                    onLoad();
                  }}
                  className="w-full block"
                />
                {children}
              </div>
            </ReactCrop>
          </div>
        </div>
      </div>

      {loupe && (
        <div
          data-testid="loupe"
          className="fixed z-50 overflow-hidden rounded-2xl border-2 border-white bg-slate-200 shadow-lg pointer-events-none"
          style={{ left: loupe.left, top: loupe.top, width: LOUPE_SIZE, height: LOUPE_SIZE }}
        >
          <div
            className="absolute"
            style={{
              width: loupe.width * LOUPE_SCALE,
              height: loupe.height * LOUPE_SCALE,
              left: LOUPE_SIZE / 2 - loupe.fx * loupe.width * LOUPE_SCALE,
              top: LOUPE_SIZE / 2 - loupe.fy * loupe.height * LOUPE_SCALE,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" className="block w-full h-full max-w-none" />
            {crop && (
              <div
                className="absolute outline-2 outline-blue-600"
                style={{
                  left: `${crop.x}%`,
                  top: `${crop.y}%`,
                  width: `${crop.width}%`,
                  height: `${crop.height}%`,
                  boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.4)",
                }}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
