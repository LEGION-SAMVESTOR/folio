// What the team keeps about a client: links, people, themes and related notes.
import { cleanUrl } from "./taskfields";

export type ClientInfo = {
  links: { label: string; url: string }[];
  people: { name: string; role: string; contact: string }[];
  themes: { name: string; note: string }[];
  notes: string[];
};
const str = (v: unknown, n = 200) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, 50) : []);

export function readInfo(v: unknown): ClientInfo {
  let x: any = v;
  if (typeof v === "string") try { x = JSON.parse(v); } catch { x = {}; }
  x = x && typeof x === "object" ? x : {};
  return {
    links: list(x.links).map((l) => ({ label: str(l?.label), url: cleanUrl(l?.url) ?? "" })).filter((l) => l.url),
    people: list(x.people).map((p) => ({ name: str(p?.name), role: str(p?.role), contact: str(p?.contact) })).filter((p) => p.name || p.contact),
    themes: list(x.themes).map((t) => ({ name: str(t?.name), note: str(t?.note, 500) })).filter((t) => t.name),
    notes: [...new Set(list(x.notes).filter((n): n is string => typeof n === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(n)))],
  };
}
