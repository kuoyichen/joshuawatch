"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import ReactCrop, { type Crop, type PercentCrop, type PixelCrop } from "react-image-crop";
import type { WrongQuestion } from "@/lib/types";
import { upsertCachedQuestion } from "@/lib/question-cache";
import { QuestionBody, Tags } from "@/components/QuestionView";
import { ProjectPicker } from "@/components/ProjectPicker";

const MAX_SIDE = 2000; // 上傳前縮小，避免超過大小限制
const CONCURRENCY = 3; // 同時辨識的題數

type Status = "pending" | "uploading" | "done" | "error";

interface Selection {
  key: number;
  pct: PercentCrop; // 在照片上的位置（百分比），用來畫編號框
  blob: Blob;
  preview: string;
  status: Status;
  error?: string;
  question?: WrongQuestion;
}

async function cropToBlob(img: HTMLImageElement, crop: PixelCrop): Promise<Blob> {
  // crop 是以畫面上顯示的尺寸計算，要換算回原始像素
  const scaleX = img.naturalWidth / img.width;
  const scaleY = img.naturalHeight / img.height;
  const sx = crop.x * scaleX;
  const sy = crop.y * scaleY;
  const sw = crop.width * scaleX;
  const sh = crop.height * scaleY;
  const ratio = Math.min(1, MAX_SIDE / Math.max(sw, sh));

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sw * ratio);
  canvas.height = Math.round(sh * ratio);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("裁切失敗"))), "image/jpeg", 0.9),
  );
}

export default function AddPage() {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const nextKey = useRef(1);

  const [src, setSrc] = useState<string | null>(null);
  const [crop, setCrop] = useState<Crop>();
  const [pixelCrop, setPixelCrop] = useState<PixelCrop>();
  const [subject, setSubject] = useState("");
  const [note, setNote] = useState("");
  const [projectId, setProjectId] = useState("");
  const [items, setItems] = useState<Selection[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const update = (key: number, patch: Partial<Selection>) =>
    setItems((list) => list.map((it) => (it.key === key ? { ...it, ...patch } : it)));

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (src) URL.revokeObjectURL(src);
    setSrc(URL.createObjectURL(file));
    setCrop(undefined);
    setPixelCrop(undefined);
    // 換新照片時，清掉還沒儲存的框選
    setItems((list) => list.filter((it) => it.status === "done"));
    setError("");
  }

  function onImageLoad() {
    // 預設框選中間偏上的區域，方便直接調整
    const img = imgRef.current!;
    setCrop({ unit: "%", x: 5, y: 5, width: 90, height: 30 });
    setPixelCrop({ unit: "px", x: img.width * 0.05, y: img.height * 0.05, width: img.width * 0.9, height: img.height * 0.3 });
  }

  async function addSelection() {
    if (!imgRef.current || !pixelCrop?.width || !pixelCrop?.height || !crop) {
      setError("請先拖曳框出一題");
      return;
    }
    setError("");
    const img = imgRef.current;
    const blob = await cropToBlob(img, pixelCrop);
    const pct: PercentCrop = {
      unit: "%",
      x: (pixelCrop.x / img.width) * 100,
      y: (pixelCrop.y / img.height) * 100,
      width: (pixelCrop.width / img.width) * 100,
      height: (pixelCrop.height / img.height) * 100,
    };
    setItems((list) => [
      ...list,
      { key: nextKey.current++, pct, blob, preview: URL.createObjectURL(blob), status: "pending" },
    ]);
    // 清掉目前的框，讓使用者直接在照片上拖曳下一題
    setCrop(undefined);
    setPixelCrop(undefined);
  }

  function removeItem(key: number) {
    setItems((list) => {
      const it = list.find((x) => x.key === key);
      if (it) URL.revokeObjectURL(it.preview);
      return list.filter((x) => x.key !== key);
    });
  }

  async function uploadOne(it: Selection) {
    update(it.key, { status: "uploading", error: undefined });
    try {
      const fd = new FormData();
      fd.append("image", it.blob, "question.jpg");
      if (subject.trim()) fd.append("subject", subject.trim());
      if (note.trim()) fd.append("note", note.trim());
      if (projectId) fd.append("projectId", projectId);
      const res = await fetch("/api/questions", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `上傳失敗（${res.status}）`);
      update(it.key, { status: "done", question: data.question });
      upsertCachedQuestion(data.question);
    } catch (e) {
      update(it.key, { status: "error", error: e instanceof Error ? e.message : "上傳失敗" });
    }
  }

  async function saveAll() {
    // 若目前還有一個框沒按「加入」，一併加入
    let queue = items.filter((it) => it.status === "pending" || it.status === "error");
    if (crop && pixelCrop?.width && pixelCrop?.height && imgRef.current) {
      const blob = await cropToBlob(imgRef.current, pixelCrop);
      const img = imgRef.current;
      const extra: Selection = {
        key: nextKey.current++,
        pct: {
          unit: "%",
          x: (pixelCrop.x / img.width) * 100,
          y: (pixelCrop.y / img.height) * 100,
          width: (pixelCrop.width / img.width) * 100,
          height: (pixelCrop.height / img.height) * 100,
        },
        blob,
        preview: URL.createObjectURL(blob),
        status: "pending",
      };
      setItems((list) => [...list, extra]);
      setCrop(undefined);
      setPixelCrop(undefined);
      queue = [...queue, extra];
    }
    if (queue.length === 0) {
      setError("請先框選至少一題");
      return;
    }
    setBusy(true);
    setError("");
    let i = 0;
    const worker = async () => {
      while (i < queue.length) await uploadOne(queue[i++]);
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
    setBusy(false);
  }

  // 編號依加入順序
  const numbered = items.map((it, idx) => ({ ...it, no: idx + 1 }));
  const onPhoto = numbered.filter((it) => it.status !== "done");
  const waiting = items.filter((it) => it.status === "pending" || it.status === "error").length;
  const hasCurrent = Boolean(crop && pixelCrop?.width && pixelCrop?.height);
  const toSave = waiting + (hasCurrent ? 1 : 0);
  const done = numbered.filter((it) => it.status === "done" && it.question);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">拍照新增錯題</h1>

      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
      <input ref={galleryRef} type="file" accept="image/*" hidden onChange={onFile} />

      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={() => cameraRef.current?.click()}
          className="py-3.5 rounded-xl bg-slate-900 text-white font-medium"
        >
          {src ? "換一張拍照" : "拍照"}
        </button>
        <button
          onClick={() => galleryRef.current?.click()}
          className="py-3.5 rounded-xl bg-white border border-slate-300 text-lg"
        >
          從相簿選
        </button>
      </div>

      {src && (
        <>
          <ol className="text-sm text-slate-600 list-decimal pl-5 space-y-0.5">
            <li>拖曳框線框住<b>一題</b>（題目加選項），按「加入這題」。</li>
            <li>在照片其他地方拖曳，框下一題，重複加入。</li>
            <li>全部框好後按「儲存全部」，每題會分別辨識。</li>
          </ol>

          <div className="rounded-xl overflow-hidden border border-slate-300 bg-slate-200 touch-none">
            <ReactCrop
              crop={crop}
              onChange={(px, pct) => {
                setCrop(pct);
                setPixelCrop(px);
              }}
              ruleOfThirds={false}
            >
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img ref={imgRef} src={src} alt="考卷照片" onLoad={onImageLoad} className="max-w-full block" />
                {onPhoto.map((it) => (
                  <div
                    key={it.key}
                    className={`absolute pointer-events-none border ${it.status === "error" ? "border-rose-500 bg-rose-500/10" : "border-emerald-500 bg-emerald-500/15"}`}
                    style={{
                      left: `${it.pct.x}%`,
                      top: `${it.pct.y}%`,
                      width: `${it.pct.width}%`,
                      height: `${it.pct.height}%`,
                    }}
                  >
                    <span className="absolute -top-0 -left-0 bg-slate-900 text-white text-xs font-bold px-1.5 py-0.5 rounded-br">
                      {it.no}
                    </span>
                  </div>
                ))}
              </div>
            </ReactCrop>
          </div>

          <button
            onClick={addSelection}
            disabled={!hasCurrent || busy}
            className="w-full py-3 rounded-xl bg-white border border-slate-300 text-slate-900 font-medium disabled:opacity-40"
          >
            加入這題（第 {items.length + 1} 題）
          </button>

          {numbered.some((it) => it.status !== "done") && (
            <ul className="grid grid-cols-3 gap-2">
              {numbered
                .filter((it) => it.status !== "done")
                .map((it) => (
                  <li key={it.key} className="relative rounded-lg border border-slate-200 bg-white p-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={it.preview} alt={`第 ${it.no} 題`} className="w-full h-20 object-contain" />
                    <div className="flex items-center justify-between text-xs mt-1 px-0.5">
                      <span className="font-semibold">第 {it.no} 題</span>
                      <span>
                        {it.status === "uploading" && "辨識中…"}
                        {it.status === "error" && <span className="text-rose-600">失敗</span>}
                      </span>
                    </div>
                    {it.error && <p className="text-[10px] text-rose-600 leading-tight">{it.error}</p>}
                    {it.status !== "uploading" && (
                      <button
                        onClick={() => removeItem(it.key)}
                        className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-slate-700 text-white text-xs"
                        aria-label="移除"
                      >
                                              </button>
                    )}
                  </li>
                ))}
            </ul>
          )}

          <div className="grid grid-cols-1 gap-3">
            <div className="text-sm space-y-1">
              <p>專案（選填）</p>
              <ProjectPicker value={projectId} onChange={setProjectId} noneLabel="不指定" />
            </div>
            <label className="text-sm">
              科目（選填，留空自動判斷）
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="例如：數學"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
              />
            </label>
            <label className="text-sm">
              備註（選填，會套用到這次儲存的每一題）
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="例如：第二次段考"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
              />
            </label>
          </div>

          <button
            onClick={saveAll}
            disabled={busy || toSave === 0}
            className="w-full py-3.5 rounded-xl bg-slate-900 text-white font-medium disabled:opacity-50"
          >
            {busy ? "辨識中，請稍候…" : `儲存全部（${toSave} 題）`}
          </button>
        </>
      )}

      {error && <p className="text-rose-600">{error}</p>}

      {done.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">已新增的錯題（{done.length}）</h2>
          {done.map((it) => (
            <Link
              key={it.key}
              href={`/questions/${it.question!.id}`}
              className="block border-b border-slate-100 py-4 space-y-2"
            >
              <Tags q={it.question!} />
              <QuestionBody q={it.question!} showImage={false} />
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
