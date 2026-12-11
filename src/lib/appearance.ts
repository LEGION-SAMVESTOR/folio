// Personal appearance settings: types, defaults, theme presets, validation and the
// CSS-variable output that the root layout renders server-side (no theme flash).
// Shared by server and client — no server imports here.
import { DEFAULT_STATUSES } from "./workcfg";

/* ------------------------------------------------------------------ ids */

export const STATUS_IDS = ["to_be_started", "in_progress", "checking", "under_updation", "pending", "hold", "paused", "preview_sent", "message_sent", "internal", "done", "cancelled"] as const;
export const PRIORITY_IDS = ["urgent", "high", "medium", "low"] as const;
export const ENTRY_IDS = ["update", "note", "blocker", "feedback"] as const;

export const SIDEBAR_SECTIONS = [
  { id: "home", label: "Home" },
  { id: "inbox", label: "Inbox" },
  { id: "tasks", label: "Tasks" },
  { id: "checkins", label: "Check-ins" },
  { id: "clients", label: "Clients" },
  { id: "day", label: "My day" },
  { id: "team", label: "Team" },
  { id: "kb", label: "Knowledge Base" },
  { id: "pages", label: "Pages" },
  { id: "favorites", label: "Favorites" },
  { id: "templates", label: "Templates" },
  { id: "trash", label: "Trash" },
] as const;
export type SidebarSection = (typeof SIDEBAR_SECTIONS)[number]["id"];

export const LANDING_PAGES = [
  { id: "/", label: "Home" },
  { id: "/tasks", label: "Tasks" },
  { id: "/checkins", label: "Check-ins" },
  { id: "/day", label: "My day" },
  { id: "/team", label: "Team" },
] as const;

/* ------------------------------------------------------------------ fonts */

export const FONTS = [
  { id: "instrument", label: "Instrument Sans", stack: `"Instrument Sans Variable", ui-sans-serif, system-ui, "Segoe UI", sans-serif`, kind: "sans" },
  { id: "inter", label: "Inter", stack: `"Inter Variable", ui-sans-serif, system-ui, "Segoe UI", sans-serif`, kind: "sans" },
  { id: "manrope", label: "Manrope", stack: `"Manrope Variable", ui-sans-serif, system-ui, sans-serif`, kind: "sans" },
  { id: "plex", label: "IBM Plex Sans", stack: `"IBM Plex Sans", ui-sans-serif, system-ui, sans-serif`, kind: "sans" },
  { id: "atkinson", label: "Atkinson Hyperlegible", stack: `"Atkinson Hyperlegible", ui-sans-serif, system-ui, sans-serif`, kind: "sans" },
  { id: "fraunces", label: "Fraunces", stack: `"Fraunces Variable", Georgia, serif`, kind: "serif" },
  { id: "source-serif", label: "Source Serif", stack: `"Source Serif 4 Variable", Georgia, serif`, kind: "serif" },
  { id: "lora", label: "Lora", stack: `"Lora Variable", Georgia, serif`, kind: "serif" },
  { id: "system", label: "System UI", stack: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`, kind: "sans" },
  { id: "mono", label: "JetBrains Mono", stack: `"JetBrains Mono Variable", ui-monospace, Consolas, monospace`, kind: "mono" },
] as const;
export type FontId = (typeof FONTS)[number]["id"];
export const fontStack = (id: string) => (FONTS.find((f) => f.id === id) ?? FONTS[0]).stack;

/* ------------------------------------------------------------------ presets */

export type Scheme = "light" | "dark";
export type Palette = {
  bg: string; sidebar: string; subtle: string; elevated: string; card: string; fg: string;
  accent: string; danger: string; success: string; warning: string;
  /** Multiplier for borders and muted text (high-contrast presets push these up). */
  contrast?: number;
};
export type Preset = { id: string; name: string; scheme: Scheme; blurb: string; palette: Palette };

export const PRESETS: Preset[] = [
  { id: "paper", name: "Paper", scheme: "light", blurb: "Warm off-white, ember accent",
    palette: { bg: "#fbfaf7", sidebar: "#f3f1ec", subtle: "#f4f2ed", elevated: "#ffffff", card: "#ffffff", fg: "#23211d", accent: "#d9622b", danger: "#c8412f", success: "#1f9d55", warning: "#c9a227" } },
  { id: "sepia", name: "Sepia", scheme: "light", blurb: "Aged paper, ink-brown text",
    palette: { bg: "#f4ecd8", sidebar: "#ebe0c6", subtle: "#ede3cb", elevated: "#fbf6ea", card: "#faf4e6", fg: "#3b2f22", accent: "#9c5b2e", danger: "#b23a2a", success: "#4f7a2e", warning: "#a87a12" } },
  { id: "rose", name: "Rose", scheme: "light", blurb: "Blush paper, raspberry accent",
    palette: { bg: "#fcf7f7", sidebar: "#f6eaec", subtle: "#f7eef0", elevated: "#ffffff", card: "#fffdfd", fg: "#2e2226", accent: "#c2456b", danger: "#c4372f", success: "#2f8a5b", warning: "#b8891a" } },
  { id: "contrast", name: "High contrast", scheme: "light", blurb: "Pure black on white",
    palette: { bg: "#ffffff", sidebar: "#f0f0f0", subtle: "#f2f2f2", elevated: "#ffffff", card: "#ffffff", fg: "#000000", accent: "#0040c1", danger: "#b00020", success: "#00702e", warning: "#8a5a00", contrast: 1.9 } },
  { id: "midnight", name: "Midnight Ink", scheme: "dark", blurb: "Deep blue-black, warm text",
    palette: { bg: "#14161b", sidebar: "#101216", subtle: "#1b1e24", elevated: "#20242b", card: "#1a1d23", fg: "#e9e6e0", accent: "#f08a4b", danger: "#ef6a55", success: "#3fbf7f", warning: "#e0b84a" } },
  { id: "slate", name: "Slate", scheme: "dark", blurb: "Cool grey-blue, sky accent",
    palette: { bg: "#1b2129", sidebar: "#161b22", subtle: "#212833", elevated: "#27303c", card: "#202733", fg: "#dfe5ec", accent: "#6ea8fe", danger: "#f47067", success: "#57c78b", warning: "#e3b341" } },
  { id: "forest", name: "Forest", scheme: "dark", blurb: "Pine shade, moss accent",
    palette: { bg: "#121a16", sidebar: "#0e1511", subtle: "#18221d", elevated: "#1e2a24", card: "#17211c", fg: "#e2ebe4", accent: "#6fcf97", danger: "#ef6a55", success: "#6fcf97", warning: "#d8b45a" } },
  { id: "contrast-dark", name: "High contrast night", scheme: "dark", blurb: "Pure white on black",
    palette: { bg: "#000000", sidebar: "#0a0a0a", subtle: "#111111", elevated: "#161616", card: "#0d0d0d", fg: "#ffffff", accent: "#ffd43b", danger: "#ff6b6b", success: "#5ee08f", warning: "#ffd43b", contrast: 1.9 } },
];
export const presetById = (id: string, scheme: Scheme): Preset =>
  PRESETS.find((p) => p.id === id && p.scheme === scheme) ?? PRESETS.find((p) => p.id === (scheme === "dark" ? "midnight" : "paper"))!;

/* ------------------------------------------------------------------ cartoon */

export const STYLES = ["standard", "cartoon"] as const;
export type Style = (typeof STYLES)[number];
export const MOTIONS = ["off", "subtle", "playful"] as const;
export type Motion = (typeof MOTIONS)[number];
export const PICTURE_MODES = ["front", "behind", "off"] as const;
export type PictureMode = (typeof PICTURE_MODES)[number];
export const CARTOON_IDS = ["classic", "sunshine", "crayon", "gadget"] as const;
export type CartoonId = (typeof CARTOON_IDS)[number];
/** How many pictures of their own a person can add to each cartoon palette. */
export const PICTURE_LIMIT = 4;

/** A cartoon palette also decides the ink its outlines are drawn with, its hard shadows and its tape. */
export type ToonPalette = Palette & { ink: string; hard: string; tape: string };
export const CARTOONS: { id: CartoonId; name: string; blurb: string; light: ToonPalette; dark: ToonPalette }[] = [
  { id: "classic", name: "Classic", blurb: "Newsprint and tomato ink",
    light: { bg: "#fbf0d9", sidebar: "#f5e5c3", subtle: "#f6e8cb", elevated: "#fffdf6", card: "#fffdf6", fg: "#1a1512", accent: "#e2452c", danger: "#c62828", success: "#23894a", warning: "#b27a00", ink: "#1a1512", hard: "#1a1512", tape: "#f3c969" },
    dark: { bg: "#1f1c27", sidebar: "#191620", subtle: "#292533", elevated: "#322d3f", card: "#2b2736", fg: "#f9f1e2", accent: "#ff7a52", danger: "#ff6b62", success: "#5fd08a", warning: "#f2c14e", ink: "#b9ab96", hard: "#08070b", tape: "#6a5f86" } },
  { id: "sunshine", name: "Sunshine", blurb: "Bright yellow, poster red",
    light: { bg: "#fff1b8", sidebar: "#ffe38a", subtle: "#ffe9a0", elevated: "#fffbea", card: "#fffbea", fg: "#2b1508", accent: "#d7262b", danger: "#b3161b", success: "#23793c", warning: "#9a6200", ink: "#2b1508", hard: "#2b1508", tape: "#ff8f6b" },
    dark: { bg: "#2c1512", sidebar: "#230f0d", subtle: "#381d18", elevated: "#46251e", card: "#3c201a", fg: "#fff2cc", accent: "#ffcf33", danger: "#ff7d6e", success: "#7ad67f", warning: "#ffcf33", ink: "#e0a83a", hard: "#100504", tape: "#a5322a" } },
  { id: "crayon", name: "Crayon", blurb: "Soft wax pastels",
    light: { bg: "#f4f0ff", sidebar: "#e6f4ee", subtle: "#ece6fb", elevated: "#fffefc", card: "#fffefc", fg: "#352c4a", accent: "#d95b8b", danger: "#c23b5a", success: "#2f8a68", warning: "#a56f1f", ink: "#5a4f78", hard: "#b9addb", tape: "#ffd3a8" },
    dark: { bg: "#262238", sidebar: "#1f2a33", subtle: "#302b46", elevated: "#3a3453", card: "#322d4a", fg: "#f3eeff", accent: "#ffb0cf", danger: "#ff92a5", success: "#92dcb9", warning: "#f7d08a", ink: "#a99cd2", hard: "#14111f", tape: "#5c7a8c" } },
  { id: "gadget", name: "Gadget", blurb: "Black kit, neon green glow",
    light: { bg: "#f0f7ea", sidebar: "#dff1d2", subtle: "#e5f2db", elevated: "#fcfff9", card: "#fcfff9", fg: "#0d130b", accent: "#54e01d", danger: "#c2262c", success: "#23823a", warning: "#8f6a00", ink: "#0d130b", hard: "#0d130b", tape: "#54e01d" },
    dark: { bg: "#0a0e0a", sidebar: "#060906", subtle: "#121812", elevated: "#1b231a", card: "#151b14", fg: "#ecffe4", accent: "#6dff3a", danger: "#ff6f6f", success: "#7dff8a", warning: "#e6f25a", ink: "#4fae33", hard: "#1c4a12", tape: "#2c6b1c" } },
];
export const cartoonById = (id: string) => CARTOONS.find((c) => c.id === id) ?? CARTOONS[0];
/** Comic lettering: headings and buttons only, everything people read stays in their own body font. */
export const TOON_FONT = `"Fredoka Variable", "Fredoka", ui-rounded, "Segoe UI", sans-serif`;
export const TOON_TITLE = `"Luckiest Guy", "Fredoka Variable", ui-rounded, "Segoe UI", sans-serif`;

/* ------------------------------------------------------------------ prefs */

export type Mode = "light" | "dark" | "system";
export type ColorOverrides = { accent?: string; bg?: string; sidebar?: string; fg?: string; card?: string };
export type Density = "compact" | "cosy" | "roomy";
export type Roundness = "square" | "soft" | "round" | "extra";
export type IconStyle = "outline" | "filled" | "duotone" | "rounded" | "sharp" | "minimal";
export type SidebarDisplay = "both" | "icons" | "labels";
export type StatusMarker = "auto" | "dot" | "pill" | "icon" | "emoji";
export type ClientIcon = "auto" | "emoji" | "letter" | "logo" | "icon";
export type BackgroundKind = "none" | "stars" | "aurora" | "gradient" | "grain" | "particles" | "image";
export type StarCfg = {
  density: number; twinkle: number; drift: number; bright: number; shoot: number; shootFreq: number;
  sizes: boolean; planets: boolean; cluster: boolean; click: boolean; moon: boolean; constellations: boolean;
};

export type Prefs = {
  theme: { mode: Mode; light: string; dark: string };
  colors: { light: ColorOverrides; dark: ColorOverrides };
  status: Record<string, string>;
  priority: Record<string, string>;
  entry: Record<string, string>;
  type: { body: FontId; display: FontId; size: number; leading: number };
  layout: { density: Density; roundness: Roundness; shadow: number; sidebarWidth: number };
  sidebar: { sections: SidebarSection[]; /** which sections existed when this was saved: 1 = since the Knowledge Base */ v: number };
  landing: string;
  taskView: "board" | "list";
  icons: { style: IconStyle; stroke: number; size: number; color: string; sidebar: SidebarDisplay; status: StatusMarker; client: ClientIcon };
  background: { kind: BackgroundKind; image: string; blur: number; dim: number; intensity: number; glass: boolean; glassBlur: number; glassOpacity: number; stars: StarCfg };
  customCss: string;
  style: Style;
  cartoon: CartoonId;
  /** The person's own pictures, kept separately for each cartoon palette. */
  pictures: { mode: PictureMode } & Record<CartoonId, string[]>;
  motion: Motion;
};

export const DEFAULT_STARS: StarCfg = { density: 60, twinkle: 100, drift: 100, bright: 100, shoot: 2, shootFreq: 13, sizes: true, planets: false, cluster: true, click: true, moon: true, constellations: false };

export const DEFAULT_PREFS: Prefs = {
  theme: { mode: "system", light: "paper", dark: "midnight" },
  colors: { light: {}, dark: {} },
  status: {}, priority: {}, entry: {},
  type: { body: "instrument", display: "fraunces", size: 14, leading: 1.55 },
  layout: { density: "cosy", roundness: "round", shadow: 1, sidebarWidth: 248 },
  sidebar: { sections: SIDEBAR_SECTIONS.map((s) => s.id), v: 1 },
  landing: "/",
  taskView: "board",
  icons: { style: "outline", stroke: 2, size: 100, color: "", sidebar: "both", status: "auto", client: "auto" },
  background: { kind: "none", image: "", blur: 0, dim: 30, intensity: 100, glass: false, glassBlur: 14, glassOpacity: 70, stars: DEFAULT_STARS },
  customCss: "",
  style: "standard",
  cartoon: "classic",
  pictures: { mode: "behind", classic: [], sunshine: [], crayon: [], gadget: [] },
  motion: "subtle",
};

export const CSS_LIMIT = 50_000;

/** Prefs keys that belong to the person rather than to a look; kept when applying a theme. */
export const WORKFLOW_KEYS = ["sidebar", "landing", "taskView", "motion", "pictures"] as const;

/* ------------------------------------------------------------------ validation */

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
export const clamp = (v: unknown, lo: number, hi: number, d: number) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
export const isHex = (v: unknown): v is string => typeof v === "string" && HEX.test(v.trim());
const hexOr = (v: unknown, d = "") => (isHex(v) ? v.trim().toLowerCase() : d);

/** Make user CSS safe to drop into a <style> tag: cap size, never let it close the tag. */
export function cleanCss(v: unknown): string {
  if (typeof v !== "string") return "";
  return v.slice(0, CSS_LIMIT).replace(/<\/?style/gi, "").replace(/<!--|-->/g, "");
}

/** Only same-origin uploads or plain http(s) URLs, with nothing that could break out of url("…"). */
export function cleanImageUrl(v: unknown): string {
  if (typeof v !== "string") return "";
  const s = v.trim().slice(0, 2000);
  if (!s) return "";
  if (/["'()\\<>\s]/.test(s)) return "";
  if (s.startsWith("/api/files/") || /^https?:\/\//i.test(s)) return s;
  return "";
}

function colorMap(v: unknown, ids: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  if (!isObj(v)) return out;
  for (const id of ids) if (isHex(v[id])) out[id] = (v[id] as string).toLowerCase();
  return out;
}
function overrides(v: unknown): ColorOverrides {
  const o: ColorOverrides = {};
  if (!isObj(v)) return o;
  for (const k of ["accent", "bg", "sidebar", "fg", "card"] as const) if (isHex(v[k])) o[k] = (v[k] as string).toLowerCase();
  return o;
}
const FONT_IDS = FONTS.map((f) => f.id);
const SECTION_IDS = SIDEBAR_SECTIONS.map((s) => s.id) as SidebarSection[];

/** Turn anything (stored JSON, a form payload) into a complete, clamped, whitelisted Prefs. */
export function sanitizePrefs(input: unknown): Prefs {
  const p = isObj(input) ? input : {};
  const D = DEFAULT_PREFS;
  const t = isObj(p.theme) ? p.theme : {};
  const ty = isObj(p.type) ? p.type : {};
  const l = isObj(p.layout) ? p.layout : {};
  const ic = isObj(p.icons) ? p.icons : {};
  const b = isObj(p.background) ? p.background : {};
  const s = isObj(b.stars) ? b.stars : {};
  const pics = isObj(p.pictures) ? p.pictures : {};
  const picList = (id: CartoonId) => (Array.isArray(pics[id]) ? [...new Set((pics[id] as unknown[]).map(cleanImageUrl).filter(Boolean))].slice(0, PICTURE_LIMIT) : []);
  const sections = Array.isArray(p.sidebar?.sections)
    ? [...new Set((p.sidebar.sections as unknown[]).filter((x): x is SidebarSection => SECTION_IDS.includes(x as SidebarSection)))]
    : [...D.sidebar.sections];
  // a list saved before the Knowledge Base existed can't have chosen to hide it
  if (isObj(p.sidebar) && p.sidebar.v !== 1 && !sections.includes("kb")) {
    const at = sections.findIndex((x) => x === "favorites" || x === "pages" || x === "templates" || x === "trash");
    sections.splice(at < 0 ? sections.length : at, 0, "kb");
  }
  const lightIds = PRESETS.filter((x) => x.scheme === "light").map((x) => x.id);
  const darkIds = PRESETS.filter((x) => x.scheme === "dark").map((x) => x.id);
  return {
    theme: {
      mode: oneOf(t.mode, ["light", "dark", "system"] as const, D.theme.mode),
      light: oneOf(t.light, lightIds, D.theme.light),
      dark: oneOf(t.dark, darkIds, D.theme.dark),
    },
    colors: { light: overrides(p.colors?.light), dark: overrides(p.colors?.dark) },
    status: colorMap(p.status, STATUS_IDS),
    priority: colorMap(p.priority, PRIORITY_IDS),
    entry: colorMap(p.entry, ENTRY_IDS),
    type: {
      body: oneOf(ty.body, FONT_IDS, D.type.body),
      display: oneOf(ty.display, FONT_IDS, D.type.display),
      size: Math.round(clamp(ty.size, 13, 17, D.type.size)),
      leading: Math.round(clamp(ty.leading, 1.2, 2, D.type.leading) * 100) / 100,
    },
    layout: {
      density: oneOf(l.density, ["compact", "cosy", "roomy"] as const, D.layout.density),
      roundness: oneOf(l.roundness, ["square", "soft", "round", "extra"] as const, D.layout.roundness),
      shadow: Math.round(clamp(l.shadow, 0, 2, D.layout.shadow) * 100) / 100,
      sidebarWidth: Math.round(clamp(l.sidebarWidth, 200, 360, D.layout.sidebarWidth)),
    },
    sidebar: { sections, v: 1 },
    landing: oneOf(p.landing, LANDING_PAGES.map((x) => x.id), D.landing as (typeof LANDING_PAGES)[number]["id"]),
    taskView: oneOf(p.taskView, ["board", "list"] as const, D.taskView),
    icons: {
      style: oneOf(ic.style, ["outline", "filled", "duotone", "rounded", "sharp", "minimal"] as const, D.icons.style),
      stroke: Math.round(clamp(ic.stroke, 1, 3, D.icons.stroke) * 100) / 100,
      size: Math.round(clamp(ic.size, 80, 130, D.icons.size)),
      color: ic.color === "accent" || ic.color === "muted" ? ic.color : hexOr(ic.color, ""),
      sidebar: oneOf(ic.sidebar, ["both", "icons", "labels"] as const, D.icons.sidebar),
      status: oneOf(ic.status, ["auto", "dot", "pill", "icon", "emoji"] as const, D.icons.status),
      client: oneOf(ic.client, ["auto", "emoji", "letter", "logo", "icon"] as const, D.icons.client),
    },
    background: {
      kind: oneOf(b.kind, ["none", "stars", "aurora", "gradient", "grain", "particles", "image"] as const, D.background.kind),
      image: cleanImageUrl(b.image),
      blur: Math.round(clamp(b.blur, 0, 40, D.background.blur)),
      dim: Math.round(clamp(b.dim, 0, 90, D.background.dim)),
      intensity: Math.round(clamp(b.intensity, 10, 200, D.background.intensity)),
      glass: bool(b.glass, D.background.glass),
      glassBlur: Math.round(clamp(b.glassBlur, 0, 40, D.background.glassBlur)),
      glassOpacity: Math.round(clamp(b.glassOpacity, 20, 95, D.background.glassOpacity)),
      stars: {
        density: Math.round(clamp(s.density, 10, 200, DEFAULT_STARS.density)),
        twinkle: Math.round(clamp(s.twinkle, 10, 300, DEFAULT_STARS.twinkle)),
        drift: Math.round(clamp(s.drift, 10, 400, DEFAULT_STARS.drift)),
        bright: Math.round(clamp(s.bright, 20, 200, DEFAULT_STARS.bright)),
        shoot: Math.round(clamp(s.shoot, 0, 8, DEFAULT_STARS.shoot)),
        shootFreq: Math.round(clamp(s.shootFreq, 3, 60, DEFAULT_STARS.shootFreq)),
        sizes: bool(s.sizes, DEFAULT_STARS.sizes),
        planets: bool(s.planets, DEFAULT_STARS.planets),
        cluster: bool(s.cluster, DEFAULT_STARS.cluster),
        click: bool(s.click, DEFAULT_STARS.click),
        moon: bool(s.moon, DEFAULT_STARS.moon),
        constellations: bool(s.constellations, DEFAULT_STARS.constellations),
      },
    },
    customCss: cleanCss(p.customCss),
    style: oneOf(p.style, STYLES, D.style),
    cartoon: oneOf(p.cartoon, CARTOON_IDS, D.cartoon),
    pictures: { mode: oneOf(pics.mode, PICTURE_MODES, D.pictures.mode), classic: picList("classic"), sunshine: picList("sunshine"), crayon: picList("crayon"), gadget: picList("gadget") },
    motion: oneOf(p.motion, MOTIONS, D.motion),
  };
}

/** Deep merge for plain objects (arrays and scalars replace). Used to layer office default → personal. */
export function mergePrefs(...layers: unknown[]): Prefs {
  const merge = (a: any, b: any): any => {
    if (!isObj(b)) return b === undefined ? a : b;
    const out: Record<string, any> = isObj(a) ? { ...a } : {};
    for (const [k, v] of Object.entries(b)) out[k] = isObj(v) ? merge(out[k], v) : v;
    return out;
  };
  return sanitizePrefs(layers.reduce((acc, l) => merge(acc, l), {}));
}

/* ------------------------------------------------------------------ colour maths */

export function hexToRgb(hex: string): [number, number, number] | null {
  if (!isHex(hex)) return null;
  let h = hex.trim().slice(1);
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function luminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG 2.x contrast ratio between two hex colours, 1–21. */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}
/** Text colour (near-white or near-black) that reads best on the given background. */
export const readableOn = (bg: string) => (contrastRatio(bg, "#ffffff") >= contrastRatio(bg, "#14120f") ? "#ffffff" : "#14120f");

/** a → b by t (0–1), in plain RGB. */
export function mixHex(a: string, b: string, t: number): string {
  const x = hexToRgb(a) ?? [0, 0, 0], y = hexToRgb(b) ?? [0, 0, 0];
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
}
const worstOn = (c: string, surfaces: string[]) => Math.min(...surfaces.map((s) => contrastRatio(c, s)));
/**
 * The colour itself if it already reads on every surface, otherwise the closest lighter or darker
 * version that does. When nothing can (surfaces both very light and very dark), the best available.
 */
export function ensureContrast(color: string, surfaces: string[], target: number): string {
  if (worstOn(color, surfaces) >= target) return color;
  const pole = worstOn("#ffffff", surfaces) >= worstOn("#000000", surfaces) ? "#ffffff" : "#000000";
  for (let t = 0.04; t < 1; t += 0.04) {
    const c = mixHex(color, pole, t);
    if (worstOn(c, surfaces) >= target) return c;
  }
  return pole;
}
/** Any colour as text on a tint of itself: keeps the hue, moves lightness into the theme's readable range. */
export const inkOf = (c: string) => `oklch(from ${c} clamp(var(--ink-lo), l, var(--ink-hi)) min(c, 0.15) h)`;
/** A colour as a solid background with text on it: white where it suits (darkening a touch if needed), else black. */
export function fillOf(hex: string): { background: string; color: string } {
  if (!isHex(hex) || contrastRatio(hex, "#ffffff") < 3) return { background: hex, color: readableOn(hex) };
  let c = hex;
  for (let t = 0.02; contrastRatio(c, "#ffffff") < 4.6; t += 0.02) c = mixHex(hex, "#000000", t);
  return { background: c, color: "#ffffff" };
}
/** Readable text and signal colours for a palette, checked against every surface text can sit on. */
export function readableTones(p: Palette, scheme: Scheme, surfaces: string[]) {
  const k = p.contrast ?? 1;
  const fg = ensureContrast(p.fg, surfaces, 7);
  // rows darken or lighten a little on hover and when selected; text has to survive that too
  const touched = [...surfaces, ...surfaces.map((s) => mixHex(s, fg, 0.1 * k))];
  const strength = (n: number) => 1 - (1 - n) / k;
  const tone = (n: number, target: number) => ensureContrast(mixHex(p.bg, fg, strength(n)), touched, target);
  // 20% tints (chips) sit between a surface and a mid colour
  const lums = surfaces.map(luminance);
  const lightPage = luminance(p.bg) > 0.18;
  const ground = lightPage ? surfaces[lums.indexOf(Math.min(...lums))] : surfaces[lums.indexOf(Math.max(...lums))];
  const tinted = luminance(mixHex(ground, lightPage ? "#707070" : "#b0b0b0", 0.22));
  const want = k > 1 ? 7.5 : 5.8;
  const need = lightPage ? (tinted + 0.05) / want - 0.05 : (tinted + 0.05) * want - 0.05;
  const edge = Math.cbrt(Math.min(0.9, Math.max(0.005, need))).toFixed(3);
  const { background: fill, color: onFill } = fillOf(p.accent);
  return {
    fg,
    muted: tone(scheme === "dark" ? 0.7 : 0.72, 5.5),
    faint: tone(0.52, 4.6),
    control: ensureContrast(mixHex(p.bg, fg, 0.3), surfaces, 3.1),
    accent: ensureContrast(p.accent, surfaces, 3),
    accentInk: ensureContrast(p.accent, surfaces, 4.5),
    accentIcon: ensureContrast(p.accent, touched, 3.1),
    accentFill: fill,
    accentFillHover: mixHex(fill, onFill === "#ffffff" ? "#000000" : "#ffffff", 0.14),
    accentFg: onFill,
    danger: ensureContrast(p.danger, surfaces, 4.6),
    success: ensureContrast(p.success, surfaces, 4.6),
    warning: ensureContrast(p.warning, surfaces, 4.6),
    inkLo: lightPage ? "0" : edge,
    inkHi: lightPage ? edge : "1",
  };
}

/** The resolved palette for a scheme: preset + personal overrides. Cartoon palettes are complete sets and take no overrides. */
export function resolvePalette(prefs: Prefs, scheme: Scheme): Palette {
  if (prefs.style === "cartoon") return cartoonById(prefs.cartoon)[scheme];
  const base = presetById(scheme === "dark" ? prefs.theme.dark : prefs.theme.light, scheme).palette;
  const o = prefs.colors[scheme];
  return { ...base, ...(o.accent && { accent: o.accent }), ...(o.bg && { bg: o.bg }), ...(o.sidebar && { sidebar: o.sidebar }), ...(o.fg && { fg: o.fg }), ...(o.card && { card: o.card, elevated: o.card }) };
}

/* ------------------------------------------------------------------ CSS output */

const DENSITY = { compact: { row: 28, space: 0.8 }, cosy: { row: 34, space: 1 }, roomy: { row: 40, space: 1.2 } } as const;
const RADII = { square: [2, 3, 4], soft: [4, 6, 10], round: [6, 9, 14], extra: [9, 14, 22] } as const;

function schemeVars(prefs: Prefs, scheme: Scheme): string {
  const p = resolvePalette(prefs, scheme);
  const toon = prefs.style === "cartoon" ? cartoonById(prefs.cartoon)[scheme] : null;
  const o = toon ? {} as ColorOverrides : prefs.colors[scheme];
  const k = p.contrast ?? 1;
  const pct = (n: number) => `${Math.min(100, Math.round(n * k * 10) / 10)}%`;
  const mix = (c: string, n: string) => `color-mix(in srgb, ${c} ${n}, transparent)`;
  // A custom page background drags the derived surfaces along with it.
  const subtle = o.bg ? mixHex(p.bg, p.fg, 0.05) : p.subtle;
  const sidebar = o.bg && !o.sidebar ? mixHex(p.bg, p.fg, 0.04) : p.sidebar;
  const c = readableTones(p, scheme, [p.bg, sidebar, subtle, p.elevated, p.card]);
  const shadowBase = scheme === "dark" ? "0, 0, 0" : "35, 33, 29";
  const ring = scheme === "dark" ? "rgba(255, 255, 255, 0.06)" : "rgba(35, 33, 29, 0.05)";
  const [s1, s2, s3] = scheme === "dark" ? [0.3, 0.35, 0.45] : [0.06, 0.07, 0.12];
  const v: Record<string, string> = {
    "--bg": p.bg,
    "--bg-sidebar": sidebar,
    "--bg-subtle": subtle,
    "--bg-elevated": p.elevated,
    "--bg-card": p.card,
    "--bg-hover": mix(p.fg, pct(scheme === "dark" ? 6 : 5.5)),
    "--bg-active": mix(p.fg, pct(scheme === "dark" ? 10 : 9)),
    "--fg": c.fg,
    "--fg-muted": c.muted,
    "--fg-faint": c.faint,
    "--border": mix(p.fg, pct(scheme === "dark" ? 12 : 13)),
    "--border-strong": mix(p.fg, pct(scheme === "dark" ? 24 : 25)),
    "--control": c.control,
    "--accent": c.accent,
    "--accent-ink": c.accentInk,
    "--accent-icon": c.accentIcon,
    "--accent-fill": c.accentFill,
    "--accent-fill-hover": c.accentFillHover,
    "--accent-fg": c.accentFg,
    "--accent-soft": `color-mix(in srgb, ${p.accent} ${scheme === "dark" ? 18 : 13}%, transparent)`,
    "--danger": c.danger,
    "--danger-fg": readableOn(c.danger),
    "--success": c.success,
    "--success-fg": readableOn(c.success),
    "--warning": c.warning,
    "--ink-lo": c.inkLo,
    "--ink-hi": c.inkHi,
    "--shadow-sm": `0 1px 2px rgba(${shadowBase}, calc(${s1} * var(--shadow-strength)))`,
    "--shadow": `0 0 0 1px ${ring}, 0 4px 10px rgba(${shadowBase}, calc(${s2} * var(--shadow-strength))), 0 14px 32px rgba(${shadowBase}, calc(${s3} * var(--shadow-strength)))`,
    "--glass-bg": `color-mix(in srgb, ${p.bg} ${Math.max(70, prefs.background.glassOpacity)}%, transparent)`,
    "--glass-card": `color-mix(in srgb, ${p.card} ${Math.max(70, prefs.background.glassOpacity)}%, transparent)`,
    "--glass-sidebar": `color-mix(in srgb, ${sidebar} ${Math.max(84, prefs.background.glassOpacity)}%, transparent)`,
    "--glass-elevated": `color-mix(in srgb, ${p.elevated} ${Math.max(92, prefs.background.glassOpacity)}%, transparent)`,
    "color-scheme": scheme,
  };
  if (toon) Object.assign(v, {
    "--toon-ink": toon.ink,
    "--toon-hard": toon.hard,
    "--toon-tape": `color-mix(in srgb, ${toon.tape} 78%, transparent)`,
    "--border": mix(toon.ink, scheme === "dark" ? "30%" : "22%"),
    "--border-strong": mix(toon.ink, "62%"),
    "--control": ensureContrast(toon.ink, [p.bg, sidebar, subtle, p.elevated, p.card], 3.1),
    "--shadow-sm": "3px 3px 0 var(--toon-hard)",
    "--shadow": "0 0 0 2.5px var(--toon-ink), 6px 7px 0 2px var(--toon-hard)",
  });
  return Object.entries(v).map(([a, b]) => `${a}: ${b};`).join(" ");
}

function sharedVars(prefs: Prefs): string {
  const d = DENSITY[prefs.layout.density];
  const toon = prefs.style === "cartoon";
  const r = toon ? [9, 13, 18] : RADII[prefs.layout.roundness];
  const ic = prefs.icons;
  const iconColor = ic.color === "accent" ? "var(--accent-icon)" : ic.color === "muted" ? "var(--fg-muted)" : ic.color ? inkOf(ic.color) : "currentColor";
  const v: Record<string, string> = {
    "--font-body": fontStack(prefs.type.body),
    "--font-display": toon ? TOON_FONT : fontStack(prefs.type.display),
    "--text-base": `${prefs.type.size}px`,
    "--leading": String(prefs.type.leading),
    "--radius-sm": `${r[0]}px`,
    "--radius": `${r[1]}px`,
    "--radius-lg": `${r[2]}px`,
    "--shadow-strength": String(prefs.layout.shadow),
    "--sidebar-w": `${prefs.layout.sidebarWidth}px`,
    "--row-h": `${d.row}px`,
    "--space": String(d.space),
    "--icon-stroke": String(ic.stroke),
    "--icon-size": `${Math.round((16 * ic.size) / 100)}px`,
    "--icon-scale": String(ic.size / 100),
    "--icon-color": iconColor,
    "--glass": prefs.background.glass ? String(Math.round((1 - prefs.background.glassOpacity / 100) * 100) / 100) : "0",
    "--panel-blur": prefs.background.glass ? `${prefs.background.glassBlur}px` : "0px",
    "--bg-blur": `${prefs.background.blur}px`,
    "--bg-dim": String(prefs.background.dim / 100),
    "--bg-intensity": String(prefs.background.intensity / 100),
  };
  if (prefs.background.kind === "image" && prefs.background.image) v["--bg-image"] = `url("${prefs.background.image}")`;
  for (const [id, c] of Object.entries(prefs.status)) v[`--status-${id}`] = c;
  for (const [id, c] of Object.entries(prefs.priority)) v[`--priority-${id}`] = c;
  for (const [id, c] of Object.entries(prefs.entry)) v[`--entry-${id}`] = c;
  return Object.entries(v).map(([a, b]) => `${a}: ${b};`).join(" ");
}

/** Rules that only exist when an icon setting is moved off its default, so untouched icons stay as designed. */
function iconRules(prefs: Prefs): string {
  const ic = prefs.icons;
  const out: string[] = [];
  if (ic.stroke !== 2) out.push(`svg.lucide { stroke-width: var(--icon-stroke); }`);
  if (ic.size !== 100) out.push(`svg.lucide { zoom: var(--icon-scale); }`);
  if (ic.color) out.push(`svg.lucide { color: var(--icon-color); } :is(.btn-primary, .tick, .on-fill) svg.lucide, svg.lucide.on-fill { color: inherit; }`);
  return out.join("\n");
}

/**
 * CSS variable overrides for the given prefs.
 * scheme "both" (default) → light palette on `html:root`, dark palette on `html.dark` (what the layout renders);
 * "light" / "dark" → just that palette on `html:root` (handy for previews and tests).
 * Selectors are one notch more specific than globals.css so they win regardless of stylesheet order.
 */
export function prefsToCss(input: unknown, scheme: Scheme | "both" = "both"): string {
  const prefs = sanitizePrefs(input);
  const parts = [`html:root { ${sharedVars(prefs)} }`];
  if (scheme === "both") {
    parts.push(`html:root { ${schemeVars(prefs, "light")} }`);
    parts.push(`html.dark { ${schemeVars(prefs, "dark")} }`);
  } else {
    parts.push(`html:root { ${schemeVars(prefs, scheme)} }`);
  }
  const icons = iconRules(prefs);
  if (icons) parts.push(icons);
  return parts.join("\n").replace(/<\/?style/gi, "");
}

/** data-* attributes for <html>; appearance.css keys icon / marker / background behaviour off them. */
export function prefsToDataAttrs(input: unknown): Record<string, string> {
  const p = sanitizePrefs(input);
  return {
    "data-mode": p.theme.mode,
    "data-density": p.layout.density,
    "data-icon-style": p.icons.style,
    "data-sidebar-display": p.icons.sidebar,
    "data-status-marker": p.icons.status,
    "data-client-icon": p.icons.client,
    "data-bg": p.background.kind,
    // see-through panels and inked paper cards can't both be drawn; the cartoon look wins while it is on
    "data-glass": p.background.glass && p.style !== "cartoon" ? "on" : "off",
    "data-style": p.style,
    "data-motion": p.motion,
  };
}

/** `var(--status-done, #1f9d55)` — personal colour if set, otherwise the office colour. */
export const statusColorVar = (id: string, fallback: string) => `var(--status-${id}, ${fallback})`;
export const priorityColorVar = (id: string, fallback: string) => `var(--priority-${id}, ${fallback})`;
export const entryColorVar = (id: string, fallback: string) => `var(--entry-${id}, ${fallback})`;

export const DEFAULT_STATUS_COLORS: Record<string, string> = Object.fromEntries(DEFAULT_STATUSES.map((s) => [s.id, s.color]));

/* ------------------------------------------------------------------ custom-CSS reference */

export const STABLE_CLASSES: { name: string; what: string }[] = [
  { name: ".sidebar", what: "The left navigation column" },
  { name: ".sidebar-item", what: "One link row in the sidebar" },
  { name: ".sidebar-icon", what: "Icon inside a sidebar row" },
  { name: ".sidebar-label", what: "Text inside a sidebar row" },
  { name: ".status-chip", what: "Task status chip (wrapper)" },
  { name: ".status-dot", what: "Coloured dot inside a status chip" },
  { name: ".status-label", what: "Status text inside a chip" },
  { name: ".status-emoji", what: "Emoji marker (hidden unless the emoji marker is chosen)" },
  { name: ".priority-chip", what: "Task priority chip" },
  { name: ".client-badge", what: "Client badge wrapper" },
  { name: ".client-badge-emoji", what: "Emoji inside a client badge" },
  { name: ".client-badge-letter", what: "Letter inside a client badge" },
  { name: ".client-badge-logo", what: "Logo image inside a client badge" },
  { name: ".entry-card", what: "One entry in a task's log" },
  { name: ".panel", what: "Large surfaces (side panels, boards)" },
  { name: ".card", what: "Cards and boxed content" },
  { name: ".page-title", what: "The big title at the top of a page" },
  { name: ".menu / .menu-item", what: "Popover menus and their rows" },
  { name: ".btn / .btn-primary / .btn-outline", what: "Buttons" },
  { name: ".input", what: "Text inputs" },
  { name: ".chip", what: "Small labels" },
  { name: "svg.lucide", what: "Every icon" },
];

export const CSS_VARIABLES: { name: string; what: string }[] = [
  { name: "--bg", what: "Page background" },
  { name: "--bg-sidebar", what: "Sidebar background" },
  { name: "--bg-subtle", what: "Quiet fills (inputs, wells)" },
  { name: "--bg-elevated", what: "Menus, dialogs" },
  { name: "--bg-card", what: "Cards" },
  { name: "--bg-hover / --bg-active", what: "Row hover / selected fill" },
  { name: "--fg / --fg-muted / --fg-faint", what: "Text, secondary text, hints" },
  { name: "--border / --border-strong", what: "Hairlines" },
  { name: "--accent / --accent-ink / --accent-fill / --accent-fg / --accent-soft", what: "Brand colour, as text, as a button, text on that button, tint of it" },
  { name: "--danger / --success / --warning", what: "Signal colours" },
  { name: "--font-body / --font-display / --font-code", what: "Typefaces" },
  { name: "--text-base / --leading", what: "Base size and line height" },
  { name: "--radius-sm / --radius / --radius-lg", what: "Corner rounding" },
  { name: "--shadow-strength / --shadow-sm / --shadow", what: "Depth" },
  { name: "--sidebar-w", what: "Sidebar width" },
  { name: "--row-h / --space", what: "Row height and padding multiplier (density)" },
  { name: "--ease / --dur-fast / --dur", what: "Motion" },
  { name: "--glass / --panel-blur", what: "Frosted-panel transparency and blur" },
  { name: "--icon-stroke / --icon-size / --icon-color", what: "Icon look" },
  { name: "--status-<id> / --priority-<id> / --entry-<id>", what: "Personal status, priority and entry-type colours" },
];
