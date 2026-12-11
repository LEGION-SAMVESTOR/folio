// Which key opens which sidebar option. Folio's own links always keep the same letter, so they can be learned.
const FIXED: Record<string, string> = {
  search: "S", me: "U", "/": "H", "/inbox": "I", "/tasks": "T", "/tasks/all": "A", "/todos": "P", "/checkins": "C", "/clients": "L", "/day": "D", "/team": "M",
  "/kb": "K", "/kb/all": "N", "/kb/notebooks": "B", "/kb/topics": "O", "/kb/saved": "V",
  "/templates": "E", "/trash": "R", "/settings": "Y", "/shortcuts": "J", "/admin": "X",
};

/** One key per option. The rest (sections, saved views, pages) are numbered from the top: 1–9, then 01, 02… */
export function assignKeys(ids: string[]): string[] {
  const used = new Set<string>();
  let n = 0;
  return ids.map((id) => {
    const k = FIXED[id];
    if (k && !used.has(k)) { used.add(k); return k; }
    n++;
    return n <= 9 ? String(n) : n <= 108 ? `0${String(n - 9).padStart(2, "0")}` : "";
  });
}
