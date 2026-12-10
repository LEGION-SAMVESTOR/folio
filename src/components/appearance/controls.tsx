"use client";
// Small, token-driven controls used by the appearance settings page.
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { cx } from "@/lib/cx";
import { isHex } from "@/lib/appearance";

export function Section({ id, icon, title, blurb, children, aside }: { id: string; icon: ReactNode; title: string; blurb: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-8 border-t border-line pt-10 first:border-t-0 first:pt-0">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-[560px]">
          <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">{icon}{id.replace(/-/g, " ")}</div>
          <h2 className="font-display text-[26px] font-semibold leading-tight">{title}</h2>
          <p className="mt-1.5 text-muted">{blurb}</p>
        </div>
        {aside}
      </header>
      <div className="flex flex-col gap-7">{children}</div>
    </section>
  );
}

export function Row({ label, hint, children, wide }: { label: string; hint?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className={cx("grid gap-x-8 gap-y-2.5", wide ? "grid-cols-1" : "grid-cols-1 md:grid-cols-[200px_1fr] md:items-start")}>
      <div className="pt-1">
        <div className="text-[13.5px] font-medium">{label}</div>
        {hint && <div className="mt-0.5 text-[12.5px] leading-snug text-faint">{hint}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange, size }: { value: T; options: { id: T; label: ReactNode; icon?: ReactNode; title?: string }[]; onChange: (v: T) => void; size?: "sm" }) {
  return (
    <div className="ap-seg" role="group">
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} title={o.title} onClick={() => onChange(o.id)} className={cx(size === "sm" && "!h-6 !px-2 !text-xs")}>
          {o.icon}{o.label}
        </button>
      ))}
    </div>
  );
}

export function Range({ value, min, max, step = 1, onChange, format, reset }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; format?: (v: number) => string; reset?: number }) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <div className="flex max-w-[460px] items-center gap-3">
      <input type="range" className="ap-range" min={min} max={max} step={step} value={value}
        style={{ "--fill": `${fill}%` } as CSSProperties} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="w-14 shrink-0 text-right font-mono text-[12px] tabular-nums text-muted">{format ? format(value) : value}</span>
      {reset !== undefined && (
        <button type="button" className={cx("icon-btn shrink-0", value === reset && "invisible")} title="Reset" onClick={() => onChange(reset)}><RotateCcw size={13} /></button>
      )}
    </div>
  );
}

export function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-[var(--radius)] px-1 py-1 hover:bg-hover">
      <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)}
        className={cx("relative mt-0.5 h-[18px] w-[32px] shrink-0 rounded-full transition-colors", on ? "bg-accent" : "bg-[var(--border-strong)]")}>
        <span className={cx("absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow transition-[left] duration-150", on ? "left-[16px]" : "left-[2px]")} />
      </button>
      <span className="min-w-0">
        <span className="block text-[13.5px]">{label}</span>
        {hint && <span className="block text-[12px] text-faint">{hint}</span>}
      </span>
    </label>
  );
}

/** Colour well + hex field. `value` empty means "not overridden" and shows `fallback`. */
export function ColorField({ value, fallback, onChange, label, compact }: { value: string | undefined; fallback: string; onChange: (v: string | undefined) => void; label?: ReactNode; compact?: boolean }) {
  const shown = value || fallback;
  const pickable = isHex(shown) ? (shown.length === 4 ? `#${shown[1]}${shown[1]}${shown[2]}${shown[2]}${shown[3]}${shown[3]}` : shown) : "#888888";
  return (
    <div className={cx("flex items-center gap-2.5", compact && "gap-2")}>
      <span className="ap-swatch" style={{ background: shown }}>
        <input type="color" value={pickable} onChange={(e) => onChange(e.target.value)} aria-label={typeof label === "string" ? label : "Colour"} />
      </span>
      {label && <span className="min-w-0 flex-1 truncate text-[13px]">{label}</span>}
      {!compact && (
        <HexInput value={value} fallback={fallback} onChange={onChange} />
      )}
      <button type="button" className={cx("icon-btn", !value && "invisible")} title="Back to default" onClick={() => onChange(undefined)}><RotateCcw size={13} /></button>
    </div>
  );
}

function HexInput({ value, fallback, onChange }: { value: string | undefined; fallback: string; onChange: (v: string | undefined) => void }) {
  const [draft, setDraft] = useState(value ?? "");
  useEffect(() => setDraft(value ?? ""), [value]);
  return (
    <input className="input !h-7 w-[92px] font-mono !text-[12px]" value={draft} placeholder={isHex(fallback) ? fallback : "#"} spellCheck={false}
      onChange={(e) => {
        const v = e.target.value.trim();
        setDraft(v);
        if (v === "") onChange(undefined);
        else if (isHex(v)) onChange(v.toLowerCase());
      }}
      onBlur={() => setDraft(value ?? "")} />
  );
}
