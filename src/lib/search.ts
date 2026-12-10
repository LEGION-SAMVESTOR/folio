import { all, run } from "./db";

export function indexDoc(kind: string, refId: string, title: string, body: string) {
  run("DELETE FROM search_index WHERE kind = ? AND ref_id = ?", kind, refId);
  run("INSERT INTO search_index (kind, ref_id, title, body) VALUES (?,?,?,?)", kind, refId, title, body);
}
export function unindex(kind: string, refId: string) {
  run("DELETE FROM search_index WHERE kind = ? AND ref_id = ?", kind, refId);
}

export type SearchHit = { kind: string; ref_id: string; title: string; snippet: string; rank: number };

function ftsQuery(q: string) {
  const words = q.replace(/["*()^:]/g, " ").split(/\s+/).filter(Boolean).slice(0, 8);
  if (!words.length) return null;
  return words.map((w, i) => (i === words.length - 1 ? `"${w}"*` : `"${w}"`)).join(" ");
}

export function searchIndex(q: string, limit = 40): SearchHit[] {
  const fq = ftsQuery(q);
  if (!fq) return [];
  try {
    return all<SearchHit>(
      `SELECT kind, ref_id, title, snippet(search_index, 3, '[[', ']]', '…', 12) AS snippet, bm25(search_index, 0, 0, 5, 1) AS rank
       FROM search_index WHERE search_index MATCH ? ORDER BY rank LIMIT ?`, fq, limit);
  } catch {
    return [];
  }
}
