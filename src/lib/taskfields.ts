// The team's own task fields (Admin → Task fields). Shared with the browser.
export const FIELD_TYPES = [
  { id: "text", label: "Text" }, { id: "url", label: "Link" }, { id: "number", label: "Number" }, { id: "date", label: "Date" },
  { id: "select", label: "Pick from a list" }, { id: "checkbox", label: "Tick box" }, { id: "person", label: "Person" },
] as const;
export type FieldType = (typeof FIELD_TYPES)[number]["id"];
export type TaskField = { id: string; name: string; type: FieldType; options: string[]; in_list: number; position: number; archived_at: number | null };

/** A web address that is safe to open, or null. Adds https:// when left out. */
export function cleanUrl(v: unknown): string | null {
  const s = String(v ?? "").trim();
  if (!s || /\s/.test(s)) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s) ? s : `https://${s}`);
    return ["http:", "https:"].includes(u.protocol) && u.hostname ? u.href.slice(0, 2000) : null;
  } catch { return null; }
}

/** The stored form of a value, null when empty. Throws when it doesn't fit the field. */
export function cleanValue(f: Pick<TaskField, "name" | "type" | "options">, v: unknown): string | null {
  const s = String(v ?? "").trim();
  if (!s || v === false) return null;
  if (f.type === "checkbox") return s === "1" || s === "true" ? "1" : null;
  if (f.type === "url") { const u = cleanUrl(s); if (!u) throw new Error(`${f.name} needs a web address, like https://example.com`); return u; }
  if (f.type === "number") { const n = Number(s.replace(/,/g, "")); if (!Number.isFinite(n)) throw new Error(`${f.name} needs a number`); return String(n); }
  if (f.type === "date") { if (!/^\d{4}-\d\d-\d\d$/.test(s)) throw new Error(`${f.name} needs a date`); return s; }
  if (f.type === "select" && !f.options.includes(s)) throw new Error(`“${s}” isn't one of the choices for ${f.name}`);
  return s.slice(0, 2000);
}

/** A link's site, for showing it briefly. */
export function linkText(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}
