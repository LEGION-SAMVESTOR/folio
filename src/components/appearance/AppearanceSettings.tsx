"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Bookmark, Building2, Check, ChevronDown, ChevronUp, Code2, Contrast, Eye, Image as ImageIcon, Info, LayoutGrid, Loader2,
  Monitor, Moon, Palette, RotateCcw, Share2, Shapes, Sparkles, Star, Sun, Trash2, TriangleAlert, Type, Upload, Inbox, Folder, CircleDot,
} from "lucide-react";
import {
  CSS_LIMIT, CSS_VARIABLES, DEFAULT_PREFS, DEFAULT_STARS, DEFAULT_STATUS_COLORS, ENTRY_IDS, FONTS, LANDING_PAGES, PRESETS, PRIORITY_IDS,
  SIDEBAR_SECTIONS, STABLE_CLASSES, STATUS_IDS, contrastRatio, fontStack, inkOf, readableOn, resolvePalette,
  type ColorOverrides, type Prefs, type Preset, type Scheme, type StarCfg,
} from "@/lib/appearance";
import { DEFAULT_STATUSES } from "@/lib/workcfg";
import { ENTRY_TYPES, PRIORITIES } from "@/lib/types";
import { applyTheme, deleteTheme, resetPrefs, savePrefs, saveTheme, setOfficeCss, setOfficeDefault, setThemeShared } from "@/app/actions/appearance";
import { flushSync } from "react-dom";
import { blend } from "@/lib/motion";
import { cx, useAction, useToast } from "@/components/ui";
import { ColorField, Range, Row, Section, Seg, Toggle } from "./controls";
import { getLive, markSaved, setLiveOfficeCss, setLivePrefs } from "./store";
import { applyModeToDocument, resolveDark } from "./AppearanceRuntime";
import { moonName, moonPhase } from "./Background";
import { CartoonSection, MotionSection } from "./CartoonSettings";

export type ThemeRow = { id: string; name: string; prefs: Prefs; creator_name: string | null; shared: boolean; mine: boolean; created_at: number };

const NAV = [
  { id: "theme", label: "Theme", icon: <Sun size={14} /> },
  { id: "style", label: "Style", icon: <Shapes size={14} /> },
  { id: "motion", label: "Motion", icon: <Sparkles size={14} /> },
  { id: "colours", label: "Colours", icon: <Palette size={14} /> },
  { id: "typography", label: "Typography", icon: <Type size={14} /> },
  { id: "layout", label: "Layout", icon: <LayoutGrid size={14} /> },
  { id: "icons", label: "Icons", icon: <Shapes size={14} /> },
  { id: "background", label: "Background", icon: <Sparkles size={14} /> },
  { id: "custom-css", label: "Custom CSS", icon: <Code2 size={14} /> },
  { id: "saved-themes", label: "Saved themes", icon: <Bookmark size={14} /> },
];

type SaveState = "idle" | "pending" | "saving" | "saved";

export function AppearanceSettings({ initial, officeDefault, themes, isAdmin, officeCss: initialOfficeCss, hasOfficeDefault }: {
  initial: Prefs; officeDefault: Prefs; themes: ThemeRow[]; isAdmin: boolean; officeCss: string; hasOfficeDefault: boolean;
}) {
  const [prefs, setPrefs] = useState<Prefs>(() => getLive()?.prefs ?? initial);
  const [save, setSave] = useState<SaveState>("idle");
  const { run } = useAction();
  const toast = useToast();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<Prefs | null>(null);

  const flush = useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    setSave("saving");
    const ok = await run(() => savePrefs(next));
    if (ok) markSaved();
    setSave(ok ? "saved" : "idle");
  }, [run]);

  // Save on leave, so nothing is lost if the person navigates away inside the debounce window.
  useEffect(() => () => { if (pending.current) void savePrefs(pending.current).then(() => markSaved()); if (timer.current) clearTimeout(timer.current); }, []);

  // the newest choice; state can trail it for a moment while a theme change fades across
  const current = useRef(prefs);
  const update = useCallback((fn: (p: Prefs) => Prefs) => {
    const cur = current.current;
    const next = fn(cur);
    current.current = next;
    const apply = () => {
      const p = current.current;
      setPrefs(p);
      setLivePrefs(p);
      applyModeToDocument(p.theme.mode);
    };
    // a whole new look fades across; small adjustments (sliders, colours) follow the hand directly
    const look = (p: Prefs) => JSON.stringify([p.theme, p.style, p.cartoon]);
    if (look(next) !== look(cur)) blend(() => flushSync(apply)); else apply();
    pending.current = next;
    setSave("pending");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 650);
  }, [flush]);

  const replaceAll = (next: Prefs) => {
    current.current = next;
    blend(() => flushSync(() => {
      setPrefs(next);
      setLivePrefs(next);
      applyModeToDocument(next.theme.mode);
    }));
    markSaved();
  };

  // Which palette the colour editors work on: whatever is showing right now.
  const [editScheme, setEditScheme] = useState<Scheme>("light");
  useEffect(() => { setEditScheme(resolveDark(prefs.theme.mode) ? "dark" : "light"); }, [prefs.theme.mode]);

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-[180px_minmax(0,1fr)] xl:grid-cols-[160px_minmax(0,1fr)_300px] xl:gap-8">
      <nav className="no-print hidden lg:block">
        <div className="sticky top-10 flex flex-col gap-0.5">
          {NAV.map((n) => (
            <a key={n.id} href={`#${n.id}`} className="flex items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-[13.5px] text-muted hover:bg-hover hover:text-fg">
              <span className="text-faint">{n.icon}</span>{n.label}
            </a>
          ))}
          <div className="mt-5 px-2.5"><SaveBadge state={save} /></div>
        </div>
      </nav>

      <div className="flex min-w-0 flex-col gap-14">
        <div className="sticky top-0 z-10 -mx-2 flex items-center justify-end bg-[color-mix(in_srgb,var(--bg)_85%,transparent)] px-2 py-2 backdrop-blur lg:hidden"><SaveBadge state={save} /></div>

        <ThemeSection prefs={prefs} update={update} />
        <CartoonSection prefs={prefs} update={update} />
        <MotionSection prefs={prefs} update={update} />
        <ColoursSection prefs={prefs} update={update} scheme={editScheme} setScheme={setEditScheme} />
        <TypographySection prefs={prefs} update={update} />
        <LayoutSection prefs={prefs} update={update} />
        <IconsSection prefs={prefs} update={update} />
        <BackgroundSection prefs={prefs} update={update} />
        <CustomCssSection prefs={prefs} update={update} isAdmin={isAdmin} initialOfficeCss={initialOfficeCss} />
        <SavedThemesSection
          prefs={prefs} themes={themes} isAdmin={isAdmin} hasOfficeDefault={hasOfficeDefault}
          onApplied={(p) => { replaceAll(p); toast("Theme applied"); }}
          onReset={async () => {
            if (timer.current) clearTimeout(timer.current);
            pending.current = null;
            if (await run(() => resetPrefs())) { replaceAll(officeDefault); setSave("saved"); toast("Back to the office default"); }
          }}
          onFlush={flush}
        />
      </div>

      {/* The preview stays in view while you scroll through the settings. */}
      <aside className="no-print hidden xl:block">
        <div className="sticky top-6"><Specimen compact /></div>
      </aside>
      <FloatingPreview />
    </div>
  );
}

/** Below the xl breakpoint there is no room for a side column: the preview floats bottom-right and can be tucked away. */
function FloatingPreview() {
  const [open, setOpen] = useState(true);
  useEffect(() => { if (window.innerWidth < 768) setOpen(false); }, []); // it would cover a phone's whole screen
  return (
    <div className="no-print fixed bottom-[calc(var(--mobile-bar,0px)+16px)] right-4 z-30 w-[min(300px,calc(100vw-2rem))] xl:hidden">
      {open ? (
        <div style={{ borderRadius: "var(--radius-lg)", boxShadow: "0 12px 32px rgba(0,0,0,.18)" }}>
          <Specimen compact onClose={() => setOpen(false)} />
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="btn btn-outline ml-auto flex items-center gap-1.5 bg-card shadow-[var(--shadow-sm)]">
          <Eye size={14} /> Show preview
        </button>
      )}
    </div>
  );
}

function SaveBadge({ state }: { state: SaveState }) {
  if (state === "idle") return <span className="text-[12px] text-faint">Changes save automatically</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-muted">
      {state === "saved" ? <Check size={13} className="text-[var(--success)]" /> : <Loader2 size={13} className="animate-spin" />}
      {state === "saved" ? "Saved to your account" : "Saving…"}
    </span>
  );
}

type SP = { prefs: Prefs; update: (fn: (p: Prefs) => Prefs) => void };

/* ================================================================== Theme */

function ThemeSection({ prefs, update }: SP) {
  const setMode = (mode: Prefs["theme"]["mode"]) => update((p) => ({ ...p, theme: { ...p.theme, mode } }));
  return (
    <Section id="theme" icon={<Sun size={12} />} title="Theme" blurb="Pick a palette for daytime and one for night. Your choice is stored with your account, so it follows you to any device.">
      <Row label="Mode" hint="System follows your device's light / dark setting.">
        <Seg value={prefs.theme.mode} onChange={setMode} options={[
          { id: "light", label: "Light", icon: <Sun size={14} /> },
          { id: "dark", label: "Dark", icon: <Moon size={14} /> },
          { id: "system", label: "System", icon: <Monitor size={14} /> },
        ]} />
      </Row>
      {prefs.style === "cartoon" ? <Row label="Palettes"><p className="pt-1 text-[13px] text-muted">The Cartoon style is on, so its own palette is showing. Change it under Style below; your usual palettes come back when you switch to Standard.</p></Row>
      : (["light", "dark"] as const).map((scheme) => (
        <Row key={scheme} label={scheme === "light" ? "Light palette" : "Dark palette"} hint={scheme === "light" ? "Used in light mode." : "Used in dark mode."}>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(136px,1fr))] gap-3">
            {PRESETS.filter((x) => x.scheme === scheme).map((preset) => (
              <PresetCard key={preset.id} preset={preset} active={prefs.theme[scheme] === preset.id}
                onPick={() => update((p) => ({ ...p, theme: { ...p.theme, [scheme]: preset.id, mode: p.theme.mode === "system" ? "system" : scheme } }))} />
            ))}
          </div>
        </Row>
      ))}
    </Section>
  );
}

function PresetCard({ preset, active, onPick }: { preset: Preset; active: boolean; onPick: () => void }) {
  const c = preset.palette;
  return (
    <button type="button" onClick={onPick} aria-pressed={active}
      className={cx("group overflow-hidden rounded-[var(--radius-lg)] border text-left transition-[box-shadow,border-color] duration-150",
        active ? "border-accent shadow-[0_0_0_3px_var(--accent-soft)]" : "border-line hover:border-[var(--border-strong)]")}>
      <div className="flex h-[74px]" style={{ background: c.bg }}>
        <div className="flex w-[30%] flex-col gap-1.5 p-2" style={{ background: c.sidebar }}>
          {[70, 52, 60].map((w, i) => <span key={i} className="h-[4px] rounded-full" style={{ width: `${w}%`, background: c.fg, opacity: i === 0 ? 0.55 : 0.25 }} />)}
        </div>
        <div className="flex flex-1 flex-col gap-1.5 p-2.5">
          <span className="h-[6px] w-[62%] rounded-full" style={{ background: c.fg, opacity: 0.8 }} />
          <div className="mt-0.5 flex-1 rounded-[5px] p-1.5" style={{ background: c.card, boxShadow: `0 0 0 1px ${c.fg}14` }}>
            <span className="block h-[3px] w-[80%] rounded-full" style={{ background: c.fg, opacity: 0.3 }} />
            <span className="mt-1.5 inline-block h-[7px] w-[34%] rounded-full" style={{ background: c.accent }} />
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-line bg-card px-2.5 py-2">
        <div className="min-w-0">
          <div className="truncate text-[13px] font-medium">{preset.name}</div>
          <div className="truncate text-[11.5px] text-faint">{preset.blurb}</div>
        </div>
        {active && <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full on-fill bg-accent text-[var(--accent-fg)]"><Check size={11} strokeWidth={3} /></span>}
      </div>
    </button>
  );
}

/** A live sample of the current look, drawn with the real tokens. */
function Specimen({ compact = false, onClose }: { compact?: boolean; onClose?: () => void }) {
  const statuses = DEFAULT_STATUSES.filter((s) => ["in_progress", "checking", "done"].includes(s.id));
  return (
    <div className="card panel overflow-hidden" style={{ background: "var(--bg-card)", borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-sm)" }}>
      <div className="flex items-center gap-2 border-b border-line px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
        <Eye size={12} /> Live preview
        {onClose && <button type="button" onClick={onClose} className="ml-auto rounded px-1.5 text-[11px] normal-case tracking-normal text-muted hover:bg-hover hover:text-fg">Hide</button>}
      </div>
      <div className={compact ? "grid gap-4 p-4" : "grid gap-6 p-5 md:grid-cols-[1.3fr_1fr]"}>
        <div className="min-w-0">
          <div className={cx("font-display font-semibold leading-tight", compact ? "text-[19px]" : "text-[24px]")}>Homepage refresh</div>
          <p className="mt-1.5 text-muted">Hero copy approved; waiting on the new product shots.</p>
          <div className="entry-card mt-3 rounded-[var(--radius)] border border-line px-3 py-2" style={{ background: "var(--bg)" }}>
            <div className="text-[11.5px] text-faint">Anil · 4:12 PM</div>
            <div className="text-[13px]">8 product page assets added.</div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {statuses.map((s) => (
              <span key={s.id} className="status-chip chip" style={{ background: `color-mix(in srgb, var(--status-${s.id}, ${s.color}) 15%, transparent)`, color: inkOf(`var(--status-${s.id}, ${s.color})`) }}>
                <span className="status-dot inline-block h-[7px] w-[7px] rounded-full" style={{ background: `var(--status-${s.id}, ${s.color})` }} />
                <span className="status-emoji">{s.id === "done" ? "✅" : s.id === "checking" ? "🔍" : "🛠️"}</span>
                <span className="status-label">{s.label}</span>
              </span>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary">Send preview</button>
            <button type="button" className="btn btn-outline">Add update</button>
          </div>
        </div>
        <div className="flex flex-col gap-1.5 rounded-[var(--radius)] p-2" style={{ background: "var(--bg-sidebar)" }}>
          {[{ i: <Inbox size={16} />, l: "Inbox", a: false }, { i: <CircleDot size={16} />, l: "Tasks", a: true }, { i: <Folder size={16} />, l: "Clients", a: false }].map((x) => (
            <div key={x.l} className={cx("sidebar-item flex items-center gap-2 rounded-[var(--radius-sm)] px-2", x.a ? "bg-active" : "")} style={{ height: "calc(var(--row-h) - 4px)" }}>
              <span className="sidebar-icon text-muted">{x.i}</span><span className="sidebar-label">{x.l}</span>
            </div>
          ))}
          <div className="mt-auto flex items-center gap-2 px-2 pt-3 text-[12px] text-faint">
            <span className="client-badge inline-flex h-5 w-5 items-center justify-center rounded-[5px] text-[11px] font-semibold text-white" style={{ background: "#0b6e99" }}>
              <span className="client-badge-letter">A</span>
            </span>
            Acme Store
          </div>
        </div>
      </div>
    </div>
  );
}

/* ================================================================== Colours */

const COLOR_KEYS: { key: keyof ColorOverrides; label: string; from: (c: ReturnType<typeof resolvePalette>) => string }[] = [
  { key: "accent", label: "Accent", from: (c) => c.accent },
  { key: "bg", label: "Background", from: (c) => c.bg },
  { key: "sidebar", label: "Sidebar", from: (c) => c.sidebar },
  { key: "fg", label: "Text", from: (c) => c.fg },
  { key: "card", label: "Cards & menus", from: (c) => c.card },
];
const ACCENTS = ["#d9622b", "#c2456b", "#8b5cf6", "#3b82d6", "#0f9d8a", "#2c9c6a", "#c9a227", "#64473a"];

function ColoursSection({ prefs, update, scheme, setScheme }: SP & { scheme: Scheme; setScheme: (s: Scheme) => void }) {
  const base = resolvePalette({ ...prefs, colors: { light: {}, dark: {} } }, scheme);
  const current = resolvePalette(prefs, scheme);
  const o = prefs.colors[scheme];
  const set = (key: keyof ColorOverrides, v: string | undefined) =>
    update((p) => {
      const next = { ...p.colors[scheme] };
      if (v) next[key] = v; else delete next[key];
      return { ...p, colors: { ...p.colors, [scheme]: next } };
    });
  const ratioBg = contrastRatio(current.fg, current.bg);
  const ratioCard = contrastRatio(current.fg, current.card);
  const worst = Math.min(ratioBg, ratioCard);
  const setMap = (group: "status" | "priority" | "entry", id: string, v: string | undefined) =>
    update((p) => {
      const next = { ...p[group] };
      if (v) next[id] = v; else delete next[id];
      return { ...p, [group]: next };
    });
  return (
    <Section id="colours" icon={<Palette size={12} />} title="Colours" blurb="Fine-tune the palette, and give statuses, priorities and entry types your own colours. Client colours stay shared with the office."
      aside={<Seg value={scheme} onChange={setScheme} options={[{ id: "light", label: "Light palette", icon: <Sun size={13} /> }, { id: "dark", label: "Dark palette", icon: <Moon size={13} /> }]} />}>
      {prefs.style === "cartoon" ? <Row label="Accent & surfaces"><p className="pt-1 text-[13px] text-muted">These come from the cartoon palette while that style is on. Your own accent and surface colours are kept for the Standard style.</p></Row> : <>
      <Row label="Accent" hint="Buttons, links, focus rings and selection.">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex gap-1.5">
            {ACCENTS.map((a) => (
              <button key={a} type="button" title={a} onClick={() => set("accent", a === base.accent ? undefined : a)}
                className={cx("flex h-7 w-7 items-center justify-center rounded-full ring-offset-2 ring-offset-[var(--bg)] transition-shadow", current.accent === a && "ring-2 ring-[var(--fg)]")}
                style={{ background: a, color: readableOn(a) }}>{current.accent === a && <Check className="on-fill" size={13} strokeWidth={3} />}</button>
            ))}
          </div>
          <span className="h-6 w-px bg-[var(--border)]" />
          <ColorField value={o.accent} fallback={base.accent} onChange={(v) => set("accent", v)} />
        </div>
      </Row>
      <Row label="Surfaces & text" hint={`Overrides for the ${scheme} palette. Empty means the preset's colour.`}>
        <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {COLOR_KEYS.filter((k) => k.key !== "accent").map((k) => (
            <div key={k.key} className="flex items-center justify-between gap-3">
              <span className="w-28 text-[13px] text-muted">{k.label}</span>
              <ColorField value={o[k.key]} fallback={k.from(base)} onChange={(v) => set(k.key, v)} />
            </div>
          ))}
        </div>
        <div className={cx("mt-4 flex items-start gap-3 rounded-[var(--radius)] border px-3.5 py-3 text-[13px]",
          worst < 4.5 ? "border-[color-mix(in_srgb,var(--warning)_45%,transparent)] bg-[color-mix(in_srgb,var(--warning)_10%,transparent)]" : "border-line bg-subtle")}>
          {worst < 4.5 ? <TriangleAlert size={16} className="mt-0.5 shrink-0 text-[var(--warning)]" /> : <Contrast size={16} className="mt-0.5 shrink-0 text-muted" />}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>Text on background <b className="font-mono tabular-nums">{ratioBg.toFixed(2)}:1</b></span>
              <span>Text on cards <b className="font-mono tabular-nums">{ratioCard.toFixed(2)}:1</b></span>
              <span className={cx("chip font-semibold", worst >= 7 ? "bg-[color-mix(in_srgb,var(--success)_16%,transparent)]" : worst >= 4.5 ? "bg-[color-mix(in_srgb,var(--success)_12%,transparent)]" : "bg-[color-mix(in_srgb,var(--warning)_18%,transparent)]")}>
                {worst >= 7 ? "AAA" : worst >= 4.5 ? "AA" : "Below AA"}
              </span>
            </div>
            {worst < 4.5 && <div className="mt-1 text-muted">Folio adjusts the text it can, but this pair is hard to read. WCAG asks for at least 4.5:1 for body text — try a darker text or lighter background (or the reverse in dark mode).</div>}
          </div>
        </div>
      </Row>
      </>}
      <Row label="Statuses" hint="Your personal colours for task statuses.">
        <ColorGrid items={STATUS_IDS.map((id) => ({ id, label: DEFAULT_STATUSES.find((s) => s.id === id)?.label ?? id, fallback: DEFAULT_STATUS_COLORS[id] ?? "#8e8a83" }))}
          values={prefs.status} onChange={(id, v) => setMap("status", id, v)} />
      </Row>
      <Row label="Priorities">
        <ColorGrid items={PRIORITY_IDS.map((id) => { const x = PRIORITIES.find((p) => p.id === id)!; return { id, label: x.label, fallback: x.color }; })}
          values={prefs.priority} onChange={(id, v) => setMap("priority", id, v)} />
      </Row>
      <Row label="Entry types">
        <ColorGrid items={ENTRY_IDS.map((id) => { const x = ENTRY_TYPES.find((p) => p.id === id)!; return { id, label: x.label, fallback: x.color }; })}
          values={prefs.entry} onChange={(id, v) => setMap("entry", id, v)} />
      </Row>
    </Section>
  );
}

function ColorGrid({ items, values, onChange }: { items: { id: string; label: string; fallback: string }[]; values: Record<string, string>; onChange: (id: string, v: string | undefined) => void }) {
  return (
    <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((it) => {
        const c = values[it.id] || it.fallback;
        return (
          <div key={it.id} className="flex items-center gap-2 rounded-[var(--radius-sm)] py-1">
            <ColorField compact value={values[it.id]} fallback={it.fallback} onChange={(v) => onChange(it.id, v)}
              label={<span className="chip font-medium" style={{ background: `color-mix(in srgb, ${c} 15%, transparent)`, color: inkOf(c) }}>{it.label}</span>} />
          </div>
        );
      })}
    </div>
  );
}

/* ================================================================== Typography */

function TypographySection({ prefs, update }: SP) {
  const t = prefs.type;
  const set = (patch: Partial<Prefs["type"]>) => update((p) => ({ ...p, type: { ...p.type, ...patch } }));
  return (
    <Section id="typography" icon={<Type size={12} />} title="Typography" blurb="All fonts ship with Folio, so they work offline and look the same on every machine.">
      <Row label="Body font" hint="Text, lists, forms.">
        <FontPicker value={t.body} onPick={(id) => set({ body: id })} sample="The quick brown fox jumps over the lazy dog." kinds={["sans", "serif", "mono"]} />
      </Row>
      <Row label="Display font" hint={prefs.style === "cartoon" ? "The Cartoon style uses its own lettering for headings." : "Page titles and section headings."}>
        <FontPicker value={t.display} onPick={(id) => set({ display: id })} sample="Weekly check-in" kinds={["serif", "sans"]} display />
      </Row>
      <Row label="Text size" hint="Base size for body text.">
        <Range value={t.size} min={13} max={17} onChange={(v) => set({ size: v })} format={(v) => `${v}px`} reset={DEFAULT_PREFS.type.size} />
      </Row>
      <Row label="Line height">
        <Range value={t.leading} min={1.2} max={2} step={0.05} onChange={(v) => set({ leading: v })} format={(v) => v.toFixed(2)} reset={DEFAULT_PREFS.type.leading} />
      </Row>
    </Section>
  );
}

function FontPicker({ value, onPick, sample, kinds, display }: { value: string; onPick: (id: Prefs["type"]["body"]) => void; sample: string; kinds: string[]; display?: boolean }) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {FONTS.filter((f) => kinds.includes(f.kind)).map((f) => (
        <button key={f.id} type="button" onClick={() => onPick(f.id)} aria-pressed={value === f.id}
          className={cx("rounded-[var(--radius)] border px-3 py-2.5 text-left transition-[border-color,box-shadow] duration-150",
            value === f.id ? "border-accent bg-[var(--accent-soft)]" : "border-line hover:border-[var(--border-strong)]")}>
          <div className="flex items-center justify-between text-[11.5px] text-faint"><span>{f.label}</span>{value === f.id && <Check size={12} className="text-accent" />}</div>
          <div className={cx("mt-1 truncate", display ? "text-[20px] font-semibold leading-tight" : "text-[14px]")} style={{ fontFamily: fontStack(f.id) }}>{sample}</div>
        </button>
      ))}
    </div>
  );
}

/* ================================================================== Layout */

function LayoutSection({ prefs, update }: SP) {
  const l = prefs.layout;
  const set = (patch: Partial<Prefs["layout"]>) => update((p) => ({ ...p, layout: { ...p.layout, ...patch } }));
  return (
    <Section id="layout" icon={<LayoutGrid size={12} />} title="Layout" blurb="Spacing, shape and depth — plus what your sidebar shows and where Folio opens.">
      <Row label="Density" hint="Row height and padding.">
        <div className="flex flex-wrap items-center gap-4">
          <Seg value={l.density} onChange={(density) => set({ density })} options={[{ id: "compact", label: "Compact" }, { id: "cosy", label: "Cosy" }, { id: "roomy", label: "Roomy" }]} />
          <div className="flex items-end gap-1" aria-hidden>
            {[28, 34, 40].map((h, i) => <span key={h} className={cx("w-5 rounded-[3px]", ["compact", "cosy", "roomy"][i] === l.density ? "bg-accent" : "bg-[var(--border-strong)]")} style={{ height: h / 2 }} />)}
          </div>
        </div>
      </Row>
      <Row label="Roundness" hint={prefs.style === "cartoon" ? "Set by the Cartoon style while it is on." : undefined}>
        <div className="flex flex-wrap items-center gap-4">
          <Seg value={l.roundness} onChange={(roundness) => set({ roundness })} options={[{ id: "square", label: "Square" }, { id: "soft", label: "Soft" }, { id: "round", label: "Round" }, { id: "extra", label: "Extra round" }]} />
          <span className="h-7 w-12 border-2 border-[var(--fg-faint)]" style={{ borderRadius: "var(--radius)" }} aria-hidden />
        </div>
      </Row>
      <Row label="Shadows" hint={prefs.style === "cartoon" ? "Set by the Cartoon style while it is on." : "0 = flat."}>
        <Range value={l.shadow} min={0} max={2} step={0.1} onChange={(v) => set({ shadow: v })} format={(v) => `${Math.round(v * 100)}%`} reset={1} />
      </Row>
      <Row label="Sidebar width">
        <Range value={l.sidebarWidth} min={200} max={360} step={4} onChange={(v) => set({ sidebarWidth: v })} format={(v) => `${v}px`} reset={DEFAULT_PREFS.layout.sidebarWidth} />
      </Row>
      <Row label="Sidebar sections" hint="Tick what you want to see; use the arrows to reorder.">
        <SidebarOrder value={prefs.sidebar.sections} onChange={(sections) => update((p) => ({ ...p, sidebar: { sections, v: 1 } }))} />
      </Row>
      <Row label="Open Folio on">
        <Seg value={prefs.landing as (typeof LANDING_PAGES)[number]["id"]} onChange={(landing) => update((p) => ({ ...p, landing }))} options={LANDING_PAGES.map((x) => ({ id: x.id, label: x.label }))} />
      </Row>
      <Row label="Task view" hint="How task lists open by default.">
        <Seg value={prefs.taskView} onChange={(taskView) => update((p) => ({ ...p, taskView }))} options={[{ id: "board", label: "Board" }, { id: "list", label: "List" }]} />
      </Row>
    </Section>
  );
}

function SidebarOrder({ value, onChange }: { value: Prefs["sidebar"]["sections"]; onChange: (v: Prefs["sidebar"]["sections"]) => void }) {
  const hidden = SIDEBAR_SECTIONS.map((s) => s.id).filter((id) => !value.includes(id));
  const rows = [...value, ...hidden];
  const label = (id: string) => SIDEBAR_SECTIONS.find((s) => s.id === id)?.label ?? id;
  const move = (i: number, d: -1 | 1) => {
    const next = [...value];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <div className="max-w-[420px] overflow-hidden rounded-[var(--radius)] border border-line">
      {rows.map((id, i) => {
        const on = value.includes(id);
        return (
          <div key={id} className={cx("flex items-center gap-2 border-b border-line px-2.5 last:border-b-0", !on && "bg-subtle")} style={{ height: "var(--row-h)" }}>
            <input type="checkbox" className="h-3.5 w-3.5 accent-[var(--accent)]" checked={on}
              onChange={() => onChange(on ? value.filter((x) => x !== id) : [...value, id])} aria-label={`Show ${label(id)}`} />
            <span className={cx("flex-1 text-[13.5px]", !on && "text-faint")}>{label(id)}</span>
            {on && (
              <span className="flex">
                <button type="button" className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} title="Move up"><ChevronUp size={14} /></button>
                <button type="button" className="icon-btn" disabled={i === value.length - 1} onClick={() => move(i, 1)} title="Move down"><ChevronDown size={14} /></button>
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ================================================================== Icons */

function IconsSection({ prefs, update }: SP) {
  const ic = prefs.icons;
  const set = (patch: Partial<Prefs["icons"]>) => update((p) => ({ ...p, icons: { ...p.icons, ...patch } }));
  const colorMode = ic.color === "" ? "default" : ic.color === "accent" || ic.color === "muted" ? ic.color : "custom";
  return (
    <Section id="icons" icon={<Shapes size={12} />} title="Icons" blurb="How icons, status markers and client badges are drawn across the app."
      aside={
        <div className="flex items-center gap-3 rounded-[var(--radius)] border border-line bg-card px-4 py-2.5 text-fg">
          {[Inbox, CircleDot, Folder, Star, Building2, ImageIcon].map((I, i) => <I key={i} size={18} />)}
        </div>
      }>
      <Row label="Style">
        <Seg value={ic.style} onChange={(style) => set({ style })} options={[
          { id: "outline", label: "Outline" }, { id: "filled", label: "Filled" }, { id: "duotone", label: "Duotone" },
          { id: "rounded", label: "Rounded" }, { id: "sharp", label: "Sharp" }, { id: "minimal", label: "Minimal" },
        ]} />
      </Row>
      <Row label="Stroke weight">
        <Range value={ic.stroke} min={1} max={3} step={0.25} onChange={(v) => set({ stroke: v })} format={(v) => v.toFixed(2)} reset={2} />
      </Row>
      <Row label="Size">
        <Range value={ic.size} min={80} max={130} step={5} onChange={(v) => set({ size: v })} format={(v) => `${v}%`} reset={100} />
      </Row>
      <Row label="Colour">
        <div className="flex flex-wrap items-center gap-3">
          <Seg value={colorMode} onChange={(m) => set({ color: m === "default" ? "" : m === "custom" ? (ic.color.startsWith("#") ? ic.color : "#3b82d6") : m })}
            options={[{ id: "default", label: "Match text" }, { id: "muted", label: "Muted" }, { id: "accent", label: "Accent" }, { id: "custom", label: "Custom" }]} />
          {colorMode === "custom" && <ColorField value={ic.color} fallback="#3b82d6" onChange={(v) => set({ color: v ?? "" })} />}
        </div>
      </Row>
      <Row label="Sidebar shows">
        <Seg value={ic.sidebar} onChange={(sidebar) => set({ sidebar })} options={[{ id: "both", label: "Icons & labels" }, { id: "icons", label: "Icons only" }, { id: "labels", label: "Labels only" }]} />
      </Row>
      <Row label="Status markers" hint="Auto keeps Folio's own design.">
        <Seg value={ic.status} onChange={(status) => set({ status })} options={[
          { id: "auto", label: "Auto" }, { id: "dot", label: "Dot" }, { id: "pill", label: "Pill" }, { id: "icon", label: "Icon only" }, { id: "emoji", label: "Emoji" },
        ]} />
      </Row>
      <Row label="Client & page icons" hint="Falls back to the letter when a client has no logo or emoji.">
        <Seg value={ic.client} onChange={(client) => set({ client })} options={[
          { id: "auto", label: "Auto" }, { id: "emoji", label: "Emoji" }, { id: "letter", label: "Letter badge" }, { id: "logo", label: "Logo" }, { id: "icon", label: "Colour square" },
        ]} />
      </Row>
    </Section>
  );
}

/* ================================================================== Background */

const BG_KINDS: { id: Prefs["background"]["kind"]; label: string; swatch: string }[] = [
  { id: "none", label: "None", swatch: "var(--bg)" },
  { id: "stars", label: "Starry night", swatch: "radial-gradient(circle at 30% 30%, #fff 0 1px, transparent 1.5px) 0 0/14px 14px, radial-gradient(circle at 70% 60%, #cfe3ff 0 1px, transparent 1.5px) 0 0/22px 22px, radial-gradient(120% 90% at 80% 0%, #24345e, #0b0e18)" },
  { id: "aurora", label: "Aurora", swatch: "radial-gradient(60% 60% at 20% 20%, #2dd4a8aa, transparent), radial-gradient(60% 60% at 80% 40%, #6d6bffaa, transparent), #10131a" },
  { id: "gradient", label: "Gradient", swatch: "radial-gradient(70% 70% at 10% 0%, color-mix(in srgb, var(--accent) 55%, transparent), transparent), radial-gradient(70% 70% at 100% 100%, #6b8cff88, transparent), var(--bg)" },
  { id: "grain", label: "Paper grain", swatch: "repeating-radial-gradient(circle at 0 0, transparent 0, var(--bg) 1px, var(--bg-subtle) 2px, var(--bg) 3px)" },
  { id: "particles", label: "Particles", swatch: "radial-gradient(circle, var(--accent) 0 1.4px, transparent 2px) 3px 5px/17px 15px, radial-gradient(circle, var(--fg-faint) 0 1px, transparent 1.6px) 0 0/11px 13px, var(--bg)" },
  { id: "image", label: "Your image", swatch: "linear-gradient(135deg, #c79a6b, #6b7fa8)" },
];

function BackgroundSection({ prefs, update }: SP) {
  const b = prefs.background;
  const set = (patch: Partial<Prefs["background"]>) => update((p) => ({ ...p, background: { ...p.background, ...patch } }));
  const setStars = (patch: Partial<StarCfg>) => update((p) => ({ ...p, background: { ...p.background, stars: { ...p.background.stars, ...patch } } }));
  const s = b.stars;
  const toast = useToast();
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const upload = async (f: File) => {
    if (!f.type.startsWith("image/")) return toast("Pick an image file", "error");
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      if (!r.ok) throw new Error(await r.text());
      const { url } = (await r.json()) as { url: string };
      set({ kind: "image", image: url });
    } catch (e) {
      toast((e as Error).message || "Upload failed", "error");
    } finally { setUploading(false); }
  };
  const phase = useMemo(() => moonPhase(), []);
  return (
    <Section id="background" icon={<Sparkles size={12} />} title="Background" blurb="A layer behind the whole app. It pauses when the tab is hidden and holds still if your device asks for reduced motion.">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        {BG_KINDS.map((k) => (
          <button key={k.id} type="button" onClick={() => set({ kind: k.id })} aria-pressed={b.kind === k.id}
            className={cx("overflow-hidden rounded-[var(--radius)] border text-left transition-[border-color,box-shadow] duration-150",
              b.kind === k.id ? "border-accent shadow-[0_0_0_3px_var(--accent-soft)]" : "border-line hover:border-[var(--border-strong)]")}>
            <div className="h-14 border-b border-line" style={{ background: k.id === "image" && b.image ? `center/cover url("${b.image}")` : k.swatch }} />
            <div className="px-2.5 py-1.5 text-[12.5px] font-medium">{k.label}</div>
          </button>
        ))}
      </div>

      {b.kind === "stars" && (
        <div className="card panel p-5" style={{ background: "var(--bg-card)", borderRadius: "var(--radius-lg)" }}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-display text-[18px] font-semibold">Night sky</div>
              <div className="text-[12.5px] text-faint">Tonight: {moonName(phase).toLowerCase()} · the moon follows the real phase.</div>
            </div>
            <button type="button" className="btn btn-outline" onClick={() => setStars(DEFAULT_STARS)}><RotateCcw size={13} /> Reset sky</button>
          </div>
          <div className="grid gap-x-10 gap-y-4 md:grid-cols-2">
            <Labeled label="Star density"><Range value={s.density} min={10} max={200} step={5} onChange={(v) => setStars({ density: v })} reset={DEFAULT_STARS.density} /></Labeled>
            <Labeled label="Brightness"><Range value={s.bright} min={20} max={200} step={5} onChange={(v) => setStars({ bright: v })} format={(v) => `${v}%`} reset={100} /></Labeled>
            <Labeled label="Twinkle speed"><Range value={s.twinkle} min={10} max={300} step={5} onChange={(v) => setStars({ twinkle: v })} format={(v) => `${v}%`} reset={100} /></Labeled>
            <Labeled label="Drift speed"><Range value={s.drift} min={10} max={400} step={5} onChange={(v) => setStars({ drift: v })} format={(v) => `${v}%`} reset={100} /></Labeled>
            <Labeled label="Shooting stars"><Range value={s.shoot} min={0} max={8} onChange={(v) => setStars({ shoot: v })} reset={DEFAULT_STARS.shoot} /></Labeled>
            <Labeled label="One every"><Range value={s.shootFreq} min={3} max={60} onChange={(v) => setStars({ shootFreq: v })} format={(v) => `${v}s`} reset={DEFAULT_STARS.shootFreq} /></Labeled>
          </div>
          <div className="mt-4 grid gap-1 sm:grid-cols-2 xl:grid-cols-3">
            <Toggle on={s.sizes} onChange={(v) => setStars({ sizes: v })} label="Varied star sizes" />
            <Toggle on={s.moon} onChange={(v) => setStars({ moon: v })} label="Moon" hint="Real current phase" />
            <Toggle on={s.constellations} onChange={(v) => setStars({ constellations: v })} label="Constellations" />
            <Toggle on={s.planets} onChange={(v) => setStars({ planets: v })} label="Planets" />
            <Toggle on={s.cluster} onChange={(v) => setStars({ cluster: v })} label="Meteor showers" hint="A burst every few minutes" />
            <Toggle on={s.click} onChange={(v) => setStars({ click: v })} label="Click to shoot" hint="Click empty space to launch one" />
          </div>
        </div>
      )}

      {["aurora", "gradient", "grain", "particles"].includes(b.kind) && (
        <Row label="Intensity"><Range value={b.intensity} min={10} max={200} step={5} onChange={(v) => set({ intensity: v })} format={(v) => `${v}%`} reset={100} /></Row>
      )}

      {b.kind === "image" && (
        <>
          <Row label="Image" hint="Upload one, or paste a link.">
            <div className="flex max-w-[560px] flex-wrap items-center gap-2">
              <input className="input min-w-[220px] flex-1" placeholder="https://… or upload" defaultValue={b.image} key={b.image}
                onBlur={(e) => { if (e.target.value.trim() !== b.image) set({ image: e.target.value.trim() }); }} />
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
              <button type="button" className="btn btn-outline" disabled={uploading} onClick={() => fileRef.current?.click()}>
                {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Upload
              </button>
            </div>
          </Row>
          <Row label="Blur"><Range value={b.blur} min={0} max={40} onChange={(v) => set({ blur: v })} format={(v) => `${v}px`} reset={0} /></Row>
          <Row label="Dim" hint="Washes the image toward your page colour so text stays readable.">
            <Range value={b.dim} min={0} max={90} onChange={(v) => set({ dim: v })} format={(v) => `${v}%`} reset={DEFAULT_PREFS.background.dim} />
          </Row>
        </>
      )}

      <Row label="Frosted glass" hint={prefs.style === "cartoon" ? "Not used by the Cartoon style." : "Make the sidebar, cards and menus translucent so the background shows through."}>
        <div className="flex max-w-[460px] flex-col gap-3">
          <Toggle on={b.glass} onChange={(v) => set({ glass: v })} label={b.glass ? "On" : "Off"} />
          {b.glass && (
            <>
              <Labeled label="Blur"><Range value={b.glassBlur} min={0} max={40} onChange={(v) => set({ glassBlur: v })} format={(v) => `${v}px`} reset={DEFAULT_PREFS.background.glassBlur} /></Labeled>
              <Labeled label="Opacity"><Range value={b.glassOpacity} min={20} max={95} onChange={(v) => set({ glassOpacity: v })} format={(v) => `${v}%`} reset={DEFAULT_PREFS.background.glassOpacity} /></Labeled>
            </>
          )}
        </div>
      </Row>
    </Section>
  );
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return <div><div className="mb-1 text-[12.5px] text-muted">{label}</div>{children}</div>;
}

/* ================================================================== Custom CSS */

function CustomCssSection({ prefs, update, isAdmin, initialOfficeCss }: SP & { isAdmin: boolean; initialOfficeCss: string }) {
  const [showHelp, setShowHelp] = useState(false);
  const [office, setOffice] = useState(initialOfficeCss);
  const { run, pending } = useAction();
  const size = new Blob([prefs.customCss]).size;
  return (
    <Section id="custom-css" icon={<Code2 size={12} />} title="Custom CSS" blurb="Your own stylesheet, applied on top of everything and previewed as you type. Only you see it."
      aside={<button type="button" className="btn btn-outline" onClick={() => setShowHelp(!showHelp)}><Info size={14} /> {showHelp ? "Hide" : "Show"} reference</button>}>
      {showHelp && <CssReference />}
      <div>
        <textarea className="input ap-code" spellCheck={false} value={prefs.customCss} placeholder={`/* e.g. */\nhtml:root { --radius: 4px; }\n.page-title { letter-spacing: -0.03em; }\n.sidebar-item:hover { background: var(--accent-soft); }`}
          onChange={(e) => { const v = e.target.value.slice(0, CSS_LIMIT); update((p) => ({ ...p, customCss: v })); }}
          onKeyDown={(e) => { if (e.key === "Tab") { e.preventDefault(); const t = e.currentTarget; const s = t.selectionStart; t.setRangeText("  ", s, t.selectionEnd, "end"); update((p) => ({ ...p, customCss: t.value })); } }} />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[12px] text-faint">
          <span>Broke something? Open any page with <a className="font-mono text-accent underline-offset-2 hover:underline" href="?safe=1">?safe=1</a> to switch all custom CSS off for that visit.</span>
          <span className="font-mono tabular-nums">{(size / 1024).toFixed(1)} / {CSS_LIMIT / 1000} KB</span>
        </div>
      </div>
      {isAdmin && (
        <div className="rounded-[var(--radius-lg)] border border-dashed border-[var(--border-strong)] p-4">
          <div className="mb-1 flex items-center gap-2 text-[13.5px] font-medium"><Building2 size={14} className="text-muted" /> Office-wide CSS <span className="chip bg-subtle text-faint">Admin</span></div>
          <p className="mb-3 text-[12.5px] text-faint">Applies to everyone, before personal CSS. Previewed live for you; saved when you press Save.</p>
          <textarea className="input ap-code !min-h-[160px]" spellCheck={false} value={office} placeholder="/* applies to the whole office */"
            onChange={(e) => { setOffice(e.target.value.slice(0, CSS_LIMIT)); setLiveOfficeCss(e.target.value.slice(0, CSS_LIMIT)); }} />
          <div className="mt-2 flex justify-end">
            <button type="button" className="btn btn-primary" disabled={pending || office === initialOfficeCss} onClick={() => run(() => setOfficeCss(office), "Office CSS saved")}>Save office CSS</button>
          </div>
        </div>
      )}
    </Section>
  );
}

function CssReference() {
  return (
    <div className="grid gap-6 rounded-[var(--radius-lg)] border border-line bg-subtle p-5 md:grid-cols-2">
      <div>
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">Stable class names</div>
        <dl className="flex flex-col gap-1.5 text-[12.5px]">
          {STABLE_CLASSES.map((c) => (
            <div key={c.name} className="grid grid-cols-[minmax(0,180px)_1fr] gap-3"><dt className="truncate font-mono text-fg">{c.name}</dt><dd className="text-muted">{c.what}</dd></div>
          ))}
        </dl>
      </div>
      <div>
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">Variables</div>
        <dl className="flex flex-col gap-1.5 text-[12.5px]">
          {CSS_VARIABLES.map((c) => (
            <div key={c.name} className="grid grid-cols-[minmax(0,220px)_1fr] gap-3"><dt className="font-mono text-fg">{c.name}</dt><dd className="text-muted">{c.what}</dd></div>
          ))}
        </dl>
        <p className="mt-4 text-[12px] leading-relaxed text-faint">
          Your settings set variables on <code className="font-mono">html:root</code> (light) and <code className="font-mono">html.dark</code> (dark) — use the same selectors to override them.
          Attributes on <code className="font-mono">&lt;html&gt;</code>: <code className="font-mono">data-mode, data-density, data-icon-style, data-sidebar-display, data-status-marker, data-client-icon, data-bg, data-glass</code>.
        </p>
      </div>
    </div>
  );
}

/* ================================================================== Saved themes */

function SavedThemesSection({ prefs, themes, isAdmin, hasOfficeDefault, onApplied, onReset, onFlush }: {
  prefs: Prefs; themes: ThemeRow[]; isAdmin: boolean; hasOfficeDefault: boolean;
  onApplied: (p: Prefs) => void; onReset: () => void; onFlush: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [share, setShare] = useState(false);
  const { run, pending } = useAction();
  const mine = themes.filter((t) => t.mine);
  const shared = themes.filter((t) => !t.mine);
  return (
    <Section id="saved-themes" icon={<Bookmark size={12} />} title="Saved themes" blurb="Keep a look you like, share it with the office, or try someone else's. Applying a theme keeps your own sidebar, start page and task view.">
      <form className="flex flex-wrap items-center gap-3" onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => saveTheme(name, prefs, share), "Theme saved")) { setName(""); setShare(false); }
      }}>
        <input className="input max-w-[280px]" placeholder="Name this look…" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        <label className="flex items-center gap-2 text-[13px] text-muted"><input type="checkbox" className="accent-[var(--accent)]" checked={share} onChange={(e) => setShare(e.target.checked)} /> Share with everyone</label>
        <button className="btn btn-primary" disabled={pending || !name.trim()}><Bookmark size={14} /> Save current look</button>
      </form>

      <ThemeList title="Yours" empty="Nothing saved yet." items={mine} onApply={async (t) => { await onFlush(); const p = await run(() => applyTheme(t.id)); if (p && typeof p === "object") onApplied(p as Prefs); }}
        onShare={(t) => run(() => setThemeShared(t.id, !t.shared), t.shared ? "No longer shared" : "Shared with everyone")}
        onDelete={(t) => { if (confirm(`Delete “${t.name}”?`)) void run(() => deleteTheme(t.id), "Theme deleted"); }} />
      <ThemeList title="Shared by others" empty="No one has shared a theme yet." items={shared}
        onApply={async (t) => { await onFlush(); const p = await run(() => applyTheme(t.id)); if (p && typeof p === "object") onApplied(p as Prefs); }}
        onDelete={isAdmin ? (t) => { if (confirm(`Delete “${t.name}” for everyone?`)) void run(() => deleteTheme(t.id), "Theme deleted"); } : undefined} />

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-6">
        <button type="button" className="btn btn-outline" onClick={onReset}><RotateCcw size={14} /> Reset to office default</button>
        {isAdmin && (
          <>
            <span className="mx-1 h-5 w-px bg-[var(--border)]" />
            <span className="chip bg-subtle text-faint">Admin</span>
            <button type="button" className="btn btn-outline" disabled={pending}
              onClick={() => { if (confirm("Make your current look the default for everyone who hasn't customised theirs?")) void run(() => setOfficeDefault({ ...prefs, customCss: "" }), "Office default updated"); }}>
              <Building2 size={14} /> Make this the office default
            </button>
            {hasOfficeDefault && (
              <button type="button" className="btn btn-danger" disabled={pending} onClick={() => run(() => setOfficeDefault(null), "Office default cleared")}>Clear office default</button>
            )}
          </>
        )}
      </div>
    </Section>
  );
}

function ThemeList({ title, empty, items, onApply, onShare, onDelete }: {
  title: string; empty: string; items: ThemeRow[];
  onApply: (t: ThemeRow) => void; onShare?: (t: ThemeRow) => void; onDelete?: (t: ThemeRow) => void;
}) {
  return (
    <div>
      <div className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">{title}</div>
      {!items.length ? <div className="rounded-[var(--radius)] border border-dashed border-line px-4 py-5 text-center text-[13px] text-faint">{empty}</div> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((t) => {
            const l = resolvePalette(t.prefs, "light"), d = resolvePalette(t.prefs, "dark");
            return (
              <div key={t.id} className="card group flex flex-col overflow-hidden" style={{ background: "var(--bg-card)", borderRadius: "var(--radius-lg)" }}>
                <div className="flex h-12">
                  <div className="flex flex-1 items-center gap-1.5 px-3" style={{ background: l.bg }}>
                    <span className="h-4 w-4 rounded-full" style={{ background: l.accent }} /><span className="h-[5px] w-10 rounded-full" style={{ background: l.fg, opacity: 0.6 }} />
                  </div>
                  <div className="flex flex-1 items-center gap-1.5 px-3" style={{ background: d.bg }}>
                    <span className="h-4 w-4 rounded-full" style={{ background: d.accent }} /><span className="h-[5px] w-10 rounded-full" style={{ background: d.fg, opacity: 0.6 }} />
                  </div>
                </div>
                <div className="flex flex-1 items-center gap-2 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-medium">{t.name}</div>
                    <div className="truncate text-[11.5px] text-faint">
                      {t.mine ? (t.shared ? "Shared with everyone" : "Only you") : `by ${t.creator_name ?? "someone"}`}
                      {t.prefs.background.kind !== "none" && ` · ${BG_KINDS.find((k) => k.id === t.prefs.background.kind)?.label.toLowerCase()}`}
                    </div>
                  </div>
                  {onShare && <button type="button" className={cx("icon-btn", t.shared && "!text-accent")} title={t.shared ? "Stop sharing" : "Share"} onClick={() => onShare(t)}><Share2 size={14} /></button>}
                  {onDelete && <button type="button" className="icon-btn hover:!text-danger" title="Delete" onClick={() => onDelete(t)}><Trash2 size={14} /></button>}
                  <button type="button" className="btn btn-outline !h-7" onClick={() => onApply(t)}>Apply</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
