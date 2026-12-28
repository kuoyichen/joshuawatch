"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import type { PercentCrop } from "react-image-crop";
import type { Concept, WrongQuestion } from "@/lib/types";
import { upsertCachedQuestion } from "@/lib/question-cache";
import { createConcept } from "@/lib/concept-cache";
import { ConceptBody } from "@/components/ConceptView";
import { QuestionBody, Tags } from "@/components/QuestionView";
import { Chip, ProjectPicker } from "@/components/ProjectPicker";
import { PhotoCropper } from "@/components/PhotoCropper";
import { apiUrl, questionHref } from "@/lib/site";
import { cropToCanvas, joinToBlob } from "@/lib/crop";

const CONCURRENCY = 3; // 同時辨識的題數

type Kind = "question" | "concept";
type Status = "pending" | "uploading" | "done" | "error";

/** 在某張照片上框的一個範圍（百分比），用來畫編號框。 */
interface Area {
  src: string;
  pct: PercentCrop;
}

/** 還沒框完的一題裡的其中一段，例如文章的一段、題目。 */
interface Part extends Area {
  key: number;
  canvas: HTMLCanvasElement;
  preview: string;
}

interface Selection {
  key: number;
  kind: Kind; // 框的是錯題還是觀念，同一張照片可以都有
  areas: Area[]; // 分段框的題目有好幾個
  blob: Blob;
  preview: string;
  status: Status;
  error?: string;
  question?: WrongQuestion;
  concept?: Concept;
}

export default function AddPage() {
  return (
    <Suspense>
      <AddForm />
    </Suspense>
  );
}

/** 照片上標示已經框好的範圍。 */
function PhotoMark({ pct, label, color }: { pct: PercentCrop; label: string | number; color: string }) {
  return (
    <div
      className={`absolute pointer-events-none border ${color}`}
      style={{ left: `${pct.x}%`, top: `${pct.y}%`, width: `${pct.width}%`, height: `${pct.height}%` }}
    >
      <span className="absolute left-0 top-0 whitespace-nowrap rounded-br bg-slate-900 px-1.5 py-0.5 text-xs font-bold text-white">
        {label}
      </span>
    </div>
  );
}

function AddForm() {
  const params = useSearchParams();
  const [kind, setKind] = useState<Kind>(params.get("type") === "concept" ? "concept" : "question");
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const nextKey = useRef(1);

  const [src, setSrc] = useState<string | null>(null);
  const [crop, setCrop] = useState<PercentCrop>();
  const [subject, setSubject] = useState("");
  const [note, setNote] = useState("");
  const [projectId, setProjectId] = useState("");
  const [items, setItems] = useState<Selection[]>([]);
  // 目前這題已經框好的段落（文章和題目分開時），按「加入這題」時接成一題
  const [parts, setParts] = useState<Part[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const unit = kind === "concept" ? "個觀念" : "題";

  const update = (key: number, patch: Partial<Selection>) =>
    setItems((list) => list.map((it) => (it.key === key ? { ...it, ...patch } : it)));

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (src) URL.revokeObjectURL(src);
    setSrc(URL.createObjectURL(file));
    setCrop(undefined);
    // 換新照片時，清掉還沒儲存的框選；一題框到一半時是要接著框另一頁，全部保留
    if (parts.length === 0) setItems((list) => list.filter((it) => it.status === "done"));
    setError("");
  }

  function onImageLoad() {
    // 接著框下一段時不預設，免得沒調整就被當成一段
    if (parts.length > 0) return;
    // 預設框選中間偏上的區域，方便直接調整
    setCrop({ unit: "%", x: 5, y: 5, width: 90, height: 30 });
  }

  /** 目前框著的範圍；還沒框時是 null。 */
  function currentPart(): Part | null {
    if (!imgRef.current || !src || !crop?.width || !crop.height) return null;
    const canvas = cropToCanvas(imgRef.current, crop);
    return { key: nextKey.current++, src, pct: crop, canvas, preview: canvas.toDataURL("image/jpeg", 0.7) };
  }

  async function addToList() {
    setBusy(true);
    try {
      await addSelection();
    } catch (e) {
      setError(e instanceof Error ? e.message : "裁切失敗");
    } finally {
      setBusy(false);
    }
  }

  /** 先把目前的框記成這一題的其中一段，接著框下一段。 */
  function addPart() {
    const part = currentPart();
    if (!part) return;
    setError("");
    setParts([...parts, part]);
    setCrop(undefined);
  }

  /** 把框好的各段加上目前框著的範圍，合成一題加進清單；什麼都沒框時回傳 null。 */
  async function addSelection(): Promise<Selection | null> {
    const current = currentPart();
    const all = current ? [...parts, current] : parts;
    if (all.length === 0) {
      setError(`請先拖曳框出一${unit}`);
      return null;
    }
    setError("");
    const blob = await joinToBlob(all.map((p) => p.canvas));
    const added: Selection = {
      key: nextKey.current++,
      kind,
      areas: all.map(({ src, pct }) => ({ src, pct })),
      blob,
      preview: URL.createObjectURL(blob),
      status: "pending",
    };
    setItems((list) => [...list, added]);
    // 清掉目前的框，讓使用者直接在照片上拖曳下一題
    setParts([]);
    setCrop(undefined);
    return added;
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
      fd.append("image", it.blob, `${it.kind}.jpg`);
      if (subject.trim()) fd.append("subject", subject.trim());
      if (note.trim()) fd.append("note", note.trim());
      if (it.kind === "concept") {
        update(it.key, { status: "done", concept: await createConcept(fd) });
        return;
      }
      if (projectId) fd.append("projectId", projectId);
      fd.append("parts", String(it.areas.length));
      const res = await fetch(apiUrl("/api/questions"), { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `上傳失敗（${res.status}）`);
      update(it.key, { status: "done", question: data.question });
      upsertCachedQuestion(data.question);
    } catch (e) {
      update(it.key, { status: "error", error: e instanceof Error ? e.message : "上傳失敗" });
    }
  }

  async function saveAll() {
    setBusy(true);
    setError("");
    try {
      const queue = items.filter((it) => it.status === "pending" || it.status === "error");
      // 若目前還有一題框好了沒按「加入」，一併加入
      if (partCount > 0) {
        const extra = await addSelection();
        if (extra) queue.push(extra);
      }
      let i = 0;
      const worker = async () => {
        while (i < queue.length) await uploadOne(queue[i++]);
      };
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
    } catch (e) {
      setError(e instanceof Error ? e.message : "裁切失敗");
    } finally {
      setBusy(false);
    }
  }

  // 編號依加入順序
  const numbered = items.map((it, idx) => ({ ...it, no: idx + 1 }));
  const onPhoto = numbered.filter((it) => it.status !== "done");
  const waiting = items.filter((it) => it.status === "pending" || it.status === "error").length;
  const hasCurrent = Boolean(crop?.width && crop.height);
  const partCount = parts.length + (hasCurrent ? 1 : 0); // 目前這題有幾段
  const toSave = waiting + (partCount ? 1 : 0);
  // 最新儲存的排在最上面
  const done = numbered
    .filter((it) => it.status === "done" && it.question)
    .sort((a, b) => b.question!.createdAt.localeCompare(a.question!.createdAt) || b.key - a.key);

  const doneConcepts = numbered.filter((it) => it.concept).reverse();
  const nameOf = (it: { kind: Kind; no: number }) => (it.kind === "concept" ? `觀念 ${it.no}` : `第 ${it.no} 題`);
  // 錯題和觀念混在一起存時，數量用「個」
  const mixed = items.some((it) => (it.status === "pending" || it.status === "error") && it.kind !== kind);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{kind === "concept" ? "拍照新增觀念" : "拍照新增錯題"}</h1>

      <div className="flex gap-2 text-sm">
        <Chip active={kind === "question"} disabled={parts.length > 0} onClick={() => setKind("question")}>
          錯題
        </Chip>
        <Chip active={kind === "concept"} disabled={parts.length > 0} onClick={() => setKind("concept")}>
          講義觀念
        </Chip>
      </div>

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
            <li>用一指拖曳框線框住<b>一{unit}</b>（{kind === "concept" ? "標題、內容和附圖" : "題目加選項"}），按「加入這{unit}」。</li>
            {kind === "question" && (
              <li>文章和題目分開時，框好文章按「先加入這段」，再框要練習的那一題，會合成一題。</li>
            )}
            <li>在照片其他地方拖曳，框下一{unit}，重複加入。</li>
            <li>全部框好後按「儲存全部」，每{unit}會分別辨識。</li>
          </ol>

          <PhotoCropper key={src} src={src} crop={crop} onChange={setCrop} onLoad={onImageLoad} imgRef={imgRef}>
            {onPhoto.flatMap((it) =>
              it.areas
                .filter((a) => a.src === src)
                .map((a, i) => (
                  <PhotoMark
                    key={`${it.key}-${i}`}
                    pct={a.pct}
                    label={it.no}
                    color={it.status === "error" ? "border-rose-500 bg-rose-500/10" : "border-emerald-500 bg-emerald-500/15"}
                  />
                )),
            )}
            {parts.map(
              (p, i) =>
                p.src === src && (
                  <PhotoMark key={p.key} pct={p.pct} label={i + 1} color="border-blue-500 bg-blue-500/10" />
                ),
            )}
          </PhotoCropper>

          {parts.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm text-slate-600">
                這一題已框 {parts.length} 段。接著框下一段（在另一頁的話，可以再拍一張），框完按「加入這題」。
              </p>
              <ul className="grid grid-cols-3 gap-2">
                {parts.map((p, i) => (
                  <li key={p.key} className="relative rounded-lg border border-slate-200 bg-white p-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.preview} alt={`第 ${i + 1} 段`} className="h-20 w-full object-contain" />
                    <p className="mt-1 text-center text-xs">第 {i + 1} 段</p>
                    <button
                      type="button"
                      onClick={() => setParts(parts.filter((x) => x.key !== p.key))}
                      disabled={busy}
                      aria-label={`移除第 ${i + 1} 段`}
                      className="absolute -right-2 -top-2 h-6 w-6 rounded-full bg-slate-700 text-xs text-white"
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {kind === "question" && (
            <button
              type="button"
              onClick={addPart}
              disabled={!hasCurrent || busy}
              className="w-full py-3 rounded-xl bg-white border border-slate-300 text-slate-900 disabled:opacity-40"
            >
              這題還有其他段，先加入這段（第 {parts.length + 1} 段）
            </button>
          )}

          <button
            onClick={addToList}
            disabled={partCount === 0 || busy}
            className="w-full py-3 rounded-xl bg-white border border-slate-300 text-slate-900 font-medium disabled:opacity-40"
          >
            加入這{unit}（{nameOf({ kind, no: items.length + 1 })}{partCount > 1 && `，共 ${partCount} 段`}）
          </button>

          {numbered.some((it) => it.status !== "done") && (
            <ul className="grid grid-cols-3 gap-2">
              {numbered
                .filter((it) => it.status !== "done")
                .map((it) => (
                  <li key={it.key} className="relative rounded-lg border border-slate-200 bg-white p-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={it.preview} alt={nameOf(it)} className="w-full h-20 object-contain" />
                    <div className="flex items-center justify-between text-xs mt-1 px-0.5">
                      <span className="font-semibold">{nameOf(it)}</span>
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
                        ✕
                      </button>
                    )}
                  </li>
                ))}
            </ul>
          )}

          <div className="grid grid-cols-1 gap-3">
            {(kind === "question" || mixed) && (
              <div className="text-sm space-y-1">
                <p>專案（選填）</p>
                <ProjectPicker value={projectId} onChange={setProjectId} noneLabel="不指定" />
              </div>
            )}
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
              備註（選填，會套用到這次儲存的每一{unit}）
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
            {busy ? "處理中，請稍候…" : `儲存全部（${toSave} ${mixed || kind === "concept" ? "個" : "題"}）`}
          </button>
        </>
      )}

      {error && <p className="text-rose-600">{error}</p>}

      {doneConcepts.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold">已新增的觀念（{doneConcepts.length}）</h2>
            <Link href="/concepts" className="text-sm text-slate-500">
              看觀念寶典 ›
            </Link>
          </div>
          {doneConcepts.map((it) => (
            <div key={it.key} className="border-b border-slate-100 py-4">
              <ConceptBody c={it.concept!} />
            </div>
          ))}
        </section>
      )}

      {done.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">已新增的錯題（{done.length}）</h2>
          {done.map((it) => (
            <Link
              key={it.key}
              href={questionHref(it.question!.id)}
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
