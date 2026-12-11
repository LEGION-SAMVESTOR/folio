"use client";
// Appearance → Style (Standard / Cartoon, with the cartoon palettes and the person's own pictures) and Motion.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Loader2, Plus, Shapes, Sparkles, X } from "lucide-react";
import { CARTOONS, PICTURE_LIMIT, cartoonById, type Prefs } from "@/lib/appearance";
import { cx, useToast } from "@/components/ui";
import { slideIn } from "@/lib/motion";
import { useReducedMotion } from "./Background";
import { Row, Section, Seg } from "./controls";

type SP = { prefs: Prefs; update: (fn: (p: Prefs) => Prefs) => void };

/** Pictures only ever show at about 150px, so shrink them before sending. */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 480 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
  cv.getContext("2d")!.drawImage(bmp, 0, 0, cv.width, cv.height);
  return new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error("Couldn't read that picture"))), "image/webp", 0.85));
}

export function CartoonSection({ prefs, update }: SP) {
  const on = prefs.style === "cartoon";
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const read = () => setDark(document.documentElement.classList.contains("dark"));
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return (
    <Section id="style" icon={<Shapes size={12} />} title="Style" blurb="Cartoon redraws Folio with ink outlines, taped paper and squashy buttons. Only headings and buttons change lettering; everything you read keeps your body font.">
      <Row label="Look">
        <Seg value={prefs.style} onChange={(style) => update((p) => ({ ...p, style }))} options={[{ id: "standard", label: "Standard" }, { id: "cartoon", label: "Cartoon" }]} />
      </Row>
      <Row label="Cartoon palette" hint="Each has a day and a night side, and follows your light / dark mode.">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-5 gap-y-6 pb-2 pr-2 pt-2">
          {CARTOONS.map((c) => {
            const t = dark ? c.dark : c.light;
            return (
              <button key={c.id} type="button" className="toon-tile" aria-pressed={on && prefs.cartoon === c.id}
                style={{ "--t-bg": t.bg, "--t-fg": t.fg, "--t-ink": t.ink, "--t-hard": t.hard, "--t-tape": t.tape } as CSSProperties}
                onClick={() => update((p) => ({ ...p, style: "cartoon", cartoon: c.id }))}>
                <span className="block text-[20px] leading-none" style={{ fontFamily: '"Luckiest Guy", "Fredoka Variable", sans-serif', letterSpacing: "0.03em" }}>{c.name}</span>
                <span className="mt-1.5 block text-[12px] leading-snug">{c.blurb}</span>
                <span className="mt-3 flex gap-1.5" aria-hidden>
                  {[t.accent, t.warning, t.success, t.card].map((x, i) => <span key={i} className="h-5 w-5 rounded-full" style={{ background: x, border: `2px solid ${t.ink}` }} />)}
                </span>
              </button>
            );
          })}
        </div>
      </Row>
      {on && <Pictures prefs={prefs} update={update} />}
    </Section>
  );
}

function Pictures({ prefs, update }: SP) {
  const id = prefs.cartoon;
  const list = prefs.pictures[id];
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const add = async (files: File[]) => {
    const room = PICTURE_LIMIT - list.length;
    setBusy(true);
    try {
      for (const f of files.slice(0, room)) {
        let blob: Blob;
        try { blob = await shrink(f); } catch { toast(`Couldn't read ${f.name}. Use a PNG, JPG, WebP or GIF.`, "error"); continue; }
        const fd = new FormData();
        fd.append("file", new File([blob], f.name.replace(/\.\w+$/, "") + ".webp", { type: "image/webp" }));
        const r = await fetch("/api/upload", { method: "POST", body: fd });
        if (!r.ok) throw new Error(await r.text());
        const { url } = (await r.json()) as { url: string };
        update((p) => ({ ...p, pictures: { ...p.pictures, [id]: [...p.pictures[id], url].slice(0, PICTURE_LIMIT) } }));
      }
      if (files.length > room) toast(`Up to ${PICTURE_LIMIT} pictures per palette`);
    } catch (e) {
      toast((e as Error).message || "Upload failed", "error");
    } finally { setBusy(false); }
  };
  return (
    <Row label="Your pictures" hint={`Up to ${PICTURE_LIMIT} for ${cartoonById(id).name}. They drift around the window.`}>
      <div className="flex flex-col items-start gap-3">
        <div className="flex flex-wrap gap-3">
          {list.map((src) => (
            <span key={src} className="relative h-[72px] w-[72px] rounded-[12px] border-2 border-[var(--toon-ink)] bg-subtle p-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" className="h-full w-full object-contain" />
              <button type="button" title="Remove this picture" aria-label="Remove this picture" className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border-2 border-[var(--toon-ink)] bg-elevated"
                onClick={() => update((p) => ({ ...p, pictures: { ...p.pictures, [id]: p.pictures[id].filter((x) => x !== src) } }))}><X size={12} /></button>
            </span>
          ))}
          {list.length < PICTURE_LIMIT && (
            <button type="button" disabled={busy} title="Add pictures" aria-label="Add pictures" onClick={() => pick.current?.click()}
              className="flex h-[72px] w-[72px] items-center justify-center rounded-[12px] border-2 border-dashed border-[var(--toon-ink)] text-muted hover:bg-hover">
              {busy ? <Loader2 size={18} className="animate-spin" /> : <Plus size={20} />}
            </button>
          )}
          <input ref={pick} type="file" accept="image/*" multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void add(f); }} />
        </div>
        <Seg value={prefs.pictures.mode} onChange={(mode) => update((p) => ({ ...p, pictures: { ...p.pictures, mode } }))}
          options={[{ id: "front", label: "In front" }, { id: "behind", label: "Behind" }, { id: "off", label: "Off" }]} />
        {prefs.pictures.mode === "front" && list.length > 0 && <p className="text-[12.5px] text-muted">In front, pictures pass over text. They never block clicks.</p>}
      </div>
    </Row>
  );
}

export function MotionSection({ prefs, update }: SP) {
  const reduced = useReducedMotion();
  const sample = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => slideIn(sample.current), 30); // once <html> carries the new setting
    return () => clearTimeout(t);
  }, [prefs.motion]);
  return (
    <Section id="motion" icon={<Sparkles size={12} />} title="Motion" blurb="How pages, panels and pop-ups move. Quick either way, around a fifth of a second.">
      <Row label="Amount" hint="Your device's reduce-motion setting always wins.">
        <div className="flex flex-col items-start gap-3">
          <Seg value={prefs.motion} onChange={(motion) => update((p) => ({ ...p, motion }))} options={[{ id: "off", label: "Off" }, { id: "subtle", label: "Subtle" }, { id: "playful", label: "Playful" }]} />
          <div ref={sample} className={cx("rounded-[var(--radius)] border border-line bg-card px-3.5 py-2 text-[13px] text-muted")}>
            {reduced ? "Your device asks for less motion, so Folio holds still." : prefs.motion === "off" ? "Everything switches instantly." : prefs.motion === "subtle" ? "A short fade and slide." : "Bigger moves with a little bounce."}
          </div>
        </div>
      </Row>
    </Section>
  );
}
