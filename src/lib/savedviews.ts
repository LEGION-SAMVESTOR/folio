export type SavedView = { id: string; name: string; href: string };

/** Only Folio's own task lists, so a saved view can never lead somewhere else. */
export function viewHref(v: unknown): string | null {
  const s = String(v ?? "");
  return s.length <= 600 && /^\/(tasks|tasks\/all|todos|clients\/[A-Za-z0-9_-]+)(\?[^#\s\\]*)?$/.test(s) ? s : null;
}
