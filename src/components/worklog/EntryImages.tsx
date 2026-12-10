"use client";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Download, ImagePlus, Loader2, X } from "lucide-react";
import { cx } from "../ui";

/** File names (as stored in data/uploads) → served URL */
export const imageUrl = (name: string) => `/api/files/${name}`;

export async function uploadImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error(`${file.name || "That file"} isn't an image`);
  if (file.size > 25 * 1024 * 1024) throw new Error("Images must be under 25 MB");
  const fd = new FormData();
  // pasted screenshots arrive as "image.png"; give them a dated name
  const name = file.name && file.name !== "image.png" ? file.name : `screenshot-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`;
  fd.append("file", file, name);
  const r = await fetch("/api/upload", { method: "POST", body: fd });
  if (!r.ok) throw new Error((await r.text()) || "Upload failed");
  const { url } = (await r.json()) as { url: string };
  return url.split("/").pop()!;
}

export const imageFiles = (list: FileList | DataTransferItemList | null | undefined): File[] => {
  if (!list) return [];
  const out: File[] = [];
  for (const item of Array.from(list as ArrayLike<File | DataTransferItem>)) {
    const f = item instanceof File ? item : item.kind === "file" ? item.getAsFile() : null;
    if (f && f.type.startsWith("image/")) out.push(f);
  }
  return out;
};

/** Editable thumbnail strip used by the entry composer. */
export function ImageAttachments({ images, uploading, onRemove, onPick }: {
  images: string[]; uploading: number; onRemove: (name: string) => void; onPick: (files: File[]) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {images.map((n) => (
        <div key={n} className="group/img relative h-16 w-16 overflow-hidden rounded-[var(--radius-sm)] border border-line bg-subtle">
          <img src={imageUrl(n)} alt="" className="h-full w-full object-cover" />
          <button type="button" onClick={() => onRemove(n)} title="Remove"
            className="absolute right-0.5 top-0.5 hidden h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white group-hover/img:flex"><X size={12} /></button>
        </div>
      ))}
      {Array.from({ length: uploading }).map((_, i) => (
        <div key={`u${i}`} className="flex h-16 w-16 items-center justify-center rounded-[var(--radius-sm)] border border-dashed border-line text-faint"><Loader2 size={16} className="animate-spin" /></div>
      ))}
      <label className="btn h-7 cursor-pointer px-2 text-[13px] text-muted" title="Attach images (or paste / drop them into the entry)">
        <ImagePlus size={15} />{images.length ? "" : "Images"}
        <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { onPick(imageFiles(e.target.files)); e.target.value = ""; }} />
      </label>
    </div>
  );
}

/** Read-only gallery inside an entry card, opens the full-size viewer. */
export function EntryGallery({ images }: { images: string[] }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!images.length) return null;
  const big = images.length === 1;
  return (
    <>
      <div className={cx("mt-2 grid gap-1.5", big ? "max-w-[420px] grid-cols-1" : "max-w-[520px] grid-cols-3 sm:grid-cols-4")}>
        {images.map((n, i) => (
          <button key={n} type="button" onClick={() => setOpen(i)}
            className={cx("overflow-hidden rounded-[var(--radius-sm)] border border-line bg-subtle transition-opacity hover:opacity-90", big ? "max-h-[280px]" : "aspect-square")}>
            <img src={imageUrl(n)} alt="" loading="lazy" className={cx("h-full w-full", big ? "object-contain" : "object-cover")} />
          </button>
        ))}
      </div>
      {open !== null && <Lightbox images={images} index={open} onClose={() => setOpen(null)} onIndex={setOpen} />}
    </>
  );
}

export function Lightbox({ images, index, onClose, onIndex }: { images: string[]; index: number; onClose: () => void; onIndex: (i: number) => void }) {
  const go = useCallback((d: number) => onIndex((index + d + images.length) % images.length), [index, images.length, onIndex]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); }
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [go, onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/85 backdrop-blur-sm" onClick={onClose}>
      <img src={imageUrl(images[index])} alt="" className="max-h-[90vh] max-w-[92vw] rounded-[var(--radius)] object-contain shadow-2xl" onClick={(e) => e.stopPropagation()} />
      <div className="absolute right-4 top-4 flex gap-2" onClick={(e) => e.stopPropagation()}>
        <a href={imageUrl(images[index])} download className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20" title="Download"><Download size={16} /></a>
        <button onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20" title="Close (Esc)"><X size={18} /></button>
      </div>
      {images.length > 1 && <>
        <button onClick={(e) => { e.stopPropagation(); go(-1); }} className="absolute left-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"><ChevronLeft size={22} /></button>
        <button onClick={(e) => { e.stopPropagation(); go(1); }} className="absolute right-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"><ChevronRight size={22} /></button>
        <div className="absolute bottom-5 text-sm tabular-nums text-white/70">{index + 1} / {images.length}</div>
      </>}
    </div>,
    document.body,
  );
}
