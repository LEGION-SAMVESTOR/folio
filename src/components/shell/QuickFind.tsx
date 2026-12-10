"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Briefcase, CheckSquare, Clock, FileText, Search, Table2 } from "lucide-react";
import { Modal, cx, Kbd } from "../ui";

type Hit = { kind: string; ref_id: string; title: string; snippet: string; href: string; subtitle?: string; icon?: string | null };

const KIND_ICON: Record<string, React.ReactNode> = {
  task: <CheckSquare size={15} />, client: <Briefcase size={15} />, page: <FileText size={15} />, row: <Table2 size={15} />,
};

export function pushRecent(item: { href: string; title: string; kind: string; icon?: string | null }) {
  try {
    const list: typeof item[] = JSON.parse(localStorage.getItem("folio-recent") || "[]").filter((x: any) => x.href !== item.href);
    list.unshift(item);
    localStorage.setItem("folio-recent", JSON.stringify(list.slice(0, 12)));
  } catch {}
}

export function QuickFind() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [hi, setHi] = useState(0);
  const [recent, setRecent] = useState<Hit[]>([]);
  const router = useRouter();
  const reqId = useRef(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "p")) { e.preventDefault(); setOpen((o) => !o); }
      // "?" opens the shortcuts page, unless the person is typing somewhere
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if (e.key === "?" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); router.push("/shortcuts"); }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("folio-quickfind", onOpen);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("folio-quickfind", onOpen); };
  }, [router]);

  useEffect(() => {
    if (!open) return;
    setQ(""); setHits([]); setHi(0);
    try { setRecent(JSON.parse(localStorage.getItem("folio-recent") || "[]").map((r: any) => ({ ...r, ref_id: r.href, snippet: "" }))); } catch {}
  }, [open]);

  useEffect(() => {
    if (!q.trim()) { setHits([]); return; }
    const id = ++reqId.current;
    const t = setTimeout(async () => {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      if (id !== reqId.current) return;
      if (res.ok) { setHits(await res.json()); setHi(0); }
    }, 120);
    return () => clearTimeout(t);
  }, [q]);

  const list = q.trim() ? hits : recent;
  const go = (h: Hit) => { setOpen(false); router.push(h.href); };

  return (
    <Modal open={open} onClose={() => setOpen(false)} width={640}>
      <div className="flex items-center gap-2 border-b border-line px-4">
        <Search size={16} className="text-faint" />
        <input
          autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search pages, tasks, clients, entries…"
          className="h-12 flex-1 bg-transparent text-[16px] outline-none"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, list.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
            if (e.key === "Enter" && list[hi]) go(list[hi]);
          }}
        />
        <Kbd>Esc</Kbd>
      </div>
      <div className="max-h-[55vh] overflow-auto p-2">
        {!q.trim() && recent.length > 0 && <div className="px-2 pb-1 text-xs font-medium text-faint">Recent</div>}
        {list.map((h, i) => (
          <button key={h.kind + h.ref_id} onMouseEnter={() => setHi(i)} onClick={() => go(h)}
            className={cx("flex w-full items-start gap-3 rounded-md px-2 py-2 text-left", i === hi && "bg-hover")}>
            <span className="mt-0.5 flex w-5 justify-center text-muted">{h.icon || (q.trim() ? KIND_ICON[h.kind] : <Clock size={15} />)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{h.title || "Untitled"}</span>
              {h.subtitle && <span className="block truncate text-xs text-faint">{h.subtitle}</span>}
              {h.snippet && (
                <span className="mt-0.5 block truncate text-xs text-muted"
                  dangerouslySetInnerHTML={{ __html: escape(h.snippet).replace(/\[\[/g, '<mark class="hit">').replace(/\]\]/g, "</mark>") }} />
              )}
            </span>
            <span className="text-[11px] capitalize text-faint">{h.kind === "row" ? "database row" : h.kind}</span>
          </button>
        ))}
        {q.trim() && !hits.length && <div className="px-2 py-6 text-center text-sm text-muted">No results for “{q}”.</div>}
        {!q.trim() && !recent.length && <div className="px-2 py-6 text-center text-sm text-muted">Type to search everything in Folio.</div>}
      </div>
    </Modal>
  );
}

function escape(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}
