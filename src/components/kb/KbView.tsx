"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Archive, ArchiveRestore, Bookmark, Clock, FileInput, FilePlus2, Hash, History, Inbox, LayoutGrid, Library, List, MoreHorizontal, Notebook, Pencil, PenLine, Plus, Search, SquareCheckBig, StickyNote, Trash2, X,
} from "lucide-react";
import { Avatar, cx, EmptyState, MenuItem, Popover, useAction } from "@/components/ui";
import { useSession } from "@/components/session";
import { PageShell } from "@/components/shell/PageShell";
import { HistoryDialog } from "@/components/history/HistoryDialog";
import { createNote, trashGroup, updateNote } from "@/app/actions/kb";
import { toggleFavorite } from "@/app/actions/social";
import { trashPage } from "@/app/actions/pages";
import { NOTE_STATUSES, type KbGroup, type KbNote, type NoteStatus } from "@/lib/types";
import { fillOf } from "@/lib/appearance";
import { relative } from "@/lib/time";
import { GroupDialog, type GroupDraft } from "./GroupDialog";
import "./kb.css";

export const KB_VIEWS = ["all", "inbox", "drafting", "finalized", "recent", "saved", "archived", "notebooks", "topics"] as const;
export type KbViewId = (typeof KB_VIEWS)[number] | "home" | "group";

const RECENT = 30;
const VIEW: Record<Exclude<KbViewId, "home" | "group">, { label: string; icon: ReactNode; empty: string; pick?: (n: KbNote) => boolean }> = {
  all: { label: "All notes", icon: <StickyNote size={15} />, empty: "No notes yet. Start one with New note.", pick: (n) => !n.archived },
  inbox: { label: "Inbox", icon: <Inbox size={15} />, empty: "Nothing waiting to be sorted.", pick: (n) => !n.archived && n.status === "inbox" },
  drafting: { label: "Drafting", icon: <PenLine size={15} />, empty: "Nothing being drafted.", pick: (n) => !n.archived && n.status === "drafting" },
  finalized: { label: "Finalized", icon: <SquareCheckBig size={15} />, empty: "Nothing finalized yet.", pick: (n) => !n.archived && n.status === "finalized" },
  recent: { label: "Recent", icon: <Clock size={15} />, empty: "Notes you and the team edit show up here.", pick: (n) => !n.archived },
  saved: { label: "Saved", icon: <Bookmark size={15} />, empty: "Bookmark a note and only you will see it here.", pick: (n) => !n.archived && n.saved },
  archived: { label: "Archived", icon: <Archive size={15} />, empty: "Archived notes leave every list but still turn up in search.", pick: (n) => n.archived },
  notebooks: { label: "Notebooks", icon: <Notebook size={15} />, empty: "" },
  topics: { label: "Topics", icon: <Hash size={15} />, empty: "" },
};
const ORDER: (keyof typeof VIEW)[] = ["all", "inbox", "drafting", "finalized", "recent", "saved", "notebooks", "topics", "archived"];

export function KbView({ view, groupId, notes, groups }: { view: KbViewId; groupId?: string; notes: KbNote[]; groups: KbGroup[] }) {
  const { me } = useSession();
  const router = useRouter();
  const { run, pending } = useAction();
  const [dialog, setDialog] = useState<GroupDraft | null>(null);
  const [history, setHistory] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<string[] | null>(null);
  const [asList, setAsList] = useState(false);
  useEffect(() => { try { setAsList(localStorage.getItem("folio-kb-list") === "1"); } catch {} }, []);
  const layout = (v: boolean) => { setAsList(v); try { localStorage.setItem("folio-kb-list", v ? "1" : "0"); } catch {} };

  // the words inside notes are searched on the server; titles match at once
  useEffect(() => {
    setHits(null);
    if (!q.trim()) return;
    const ctl = new AbortController();
    const t = setTimeout(() => fetch(`/api/kb/search?q=${encodeURIComponent(q)}`, { signal: ctl.signal }).then((r) => (r.ok ? r.json() : [])).then(setHits).catch(() => {}), 150);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q]);

  const gmap = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const group = groupId ? gmap.get(groupId) : undefined;
  const inGroup = (n: KbNote) => n.notebook_id === groupId || n.topics.includes(groupId!);
  const counts = useMemo(() => Object.fromEntries(ORDER.map((id) => [id, id === "notebooks" || id === "topics" ? groups.filter((g) => g.kind === id.slice(0, -1)).length : id === "recent" ? 0 : notes.filter(VIEW[id].pick!).length])), [notes, groups]);

  const searching = !!q.trim();
  const shown = searching
    ? notes.filter((n) => (!group || inGroup(n)) && (n.title.toLowerCase().includes(q.trim().toLowerCase()) || hits?.includes(n.id)))
    : group ? notes.filter((n) => !n.archived && inGroup(n))
    : view === "home" ? notes.filter((n) => !n.archived).slice(0, 8)
    : view === "recent" ? notes.filter((n) => !n.archived).slice(0, RECENT)
    : view === "notebooks" || view === "topics" ? [] : notes.filter(VIEW[view as keyof typeof VIEW].pick!);

  async function newNote() {
    const status = view === "drafting" || view === "finalized" ? (view as NoteStatus) : "inbox";
    const id = await run(() => createNote({ status, notebookId: group?.kind === "notebook" ? group.id : null, topicId: group?.kind === "topic" ? group.id : null }));
    if (id) router.push(`/p/${id}`);
  }

  const title = group ? group.name : view === "home" ? "Knowledge Base" : VIEW[view as keyof typeof VIEW].label;
  const icon = group ? (group.icon ? <span className="text-[24px] leading-none">{group.icon}</span> : group.kind === "topic" ? <Hash /> : <Notebook />) : view === "home" ? <Library /> : undefined;
  const list = (ns: KbNote[], empty: string) => !ns.length
    ? <EmptyState icon={<StickyNote size={24} />} title={searching ? (hits === null ? "Searching…" : "No note matches that") : empty} />
    : asList ? <NoteList notes={ns} gmap={gmap} /> : <NoteCards notes={ns} gmap={gmap} />;

  return (
    <PageShell
      title={title} icon={icon}
      subtitle={group ? <><Link href={`/kb/${group.kind}s`} className="hover:text-fg">{group.kind === "topic" ? "Topic" : "Notebook"}</Link> · {group.count} {group.count === 1 ? "note" : "notes"}</> : undefined}
      actions={<>
        {group && (
          <Popover align="end" trigger={({ toggle }) => <button className="icon-btn" title="More" onClick={toggle}><MoreHorizontal size={16} /></button>}>
            {(close) => (
              <>
                <MenuItem icon={<Pencil size={14} />} onClick={() => { close(); setDialog({ id: group.id, kind: group.kind, name: group.name, icon: group.icon, color: group.color }); }}>Edit {group.kind}</MenuItem>
                <MenuItem icon={<History size={14} />} onClick={() => { close(); setHistory(true); }}>History</MenuItem>
                {(group.created_by === me.id || !!me.is_admin) && (
                  <MenuItem icon={<Trash2 size={14} />} danger onClick={async () => { close(); if (await run(() => trashGroup(group.id))) router.push(`/kb/${group.kind}s`); }}>Move to trash</MenuItem>
                )}
              </>
            )}
          </Popover>
        )}
        {view === "home" && !!me.is_admin && <Link className="btn text-muted max-sm:hidden" href="/kb/import"><FileInput size={15} />Import from Notion</Link>}
        {!group && <button className="btn btn-outline" onClick={() => setDialog({ kind: "notebook" })}><Notebook size={15} />New notebook</button>}
        {!group && <button className="btn btn-outline" onClick={() => setDialog({ kind: "topic" })}><Hash size={15} />New topic</button>}
        <button className="btn btn-primary" disabled={pending} onClick={newNote}><FilePlus2 size={15} />New note</button>
      </>}
    >
      <div className="kb-bar no-print">
        <nav className="kb-nav" aria-label="Knowledge base">
          <Link href="/kb" data-on={view === "home" || undefined}><Library size={15} />Home</Link>
          {ORDER.map((id) => (
            <Link key={id} href={`/kb/${id}`} data-on={view === id || (group && `${group.kind}s` === id) || undefined}>{VIEW[id].icon}{VIEW[id].label}{counts[id] > 0 && <span className="kb-count">{counts[id]}</span>}</Link>
          ))}
        </nav>
        <div className="flex items-center gap-2 max-md:w-full">
          <label className="kb-search">
            <Search size={14} className="shrink-0 text-faint" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={group ? `Search ${group.name}` : "Search all notes"} aria-label="Search notes" />
            {q && <button className="icon-btn h-5 w-5" aria-label="Clear" onClick={() => setQ("")}><X size={13} /></button>}
          </label>
          <div className="seg">
            <button data-on={!asList} title="Cards" aria-label="Cards" onClick={() => layout(false)}><LayoutGrid size={15} /></button>
            <button data-on={asList} title="List" aria-label="List" onClick={() => layout(true)}><List size={15} /></button>
          </div>
        </div>
      </div>

      {searching ? list(shown, "") : view === "home" ? (
        <div className="flex flex-col gap-10">
          <Block title="Recently edited" href="/kb/recent">{list(shown, VIEW.all.empty)}</Block>
          <Block title="Notebooks" href="/kb/notebooks"><Notebooks groups={groups} notes={notes} onNew={() => setDialog({ kind: "notebook" })} /></Block>
          <Block title="Topics" href="/kb/topics"><Topics groups={groups} onNew={() => setDialog({ kind: "topic" })} /></Block>
        </div>
      ) : view === "notebooks" ? <Notebooks groups={groups} notes={notes} onNew={() => setDialog({ kind: "notebook" })} />
        : view === "topics" ? <Topics groups={groups} onNew={() => setDialog({ kind: "topic" })} />
        : list(shown, group ? `No notes in this ${group.kind} yet` : VIEW[view as keyof typeof VIEW].empty)}

      {dialog && <GroupDialog draft={dialog} onClose={() => setDialog(null)} />}
      {group && <HistoryDialog open={history} onClose={() => setHistory(false)} entity="kbgroup" id={group.id} />}
    </PageShell>
  );
}

function Block({ title, href, children }: { title: string; href: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="section-title">{title}</h2>
        <Link href={href} className="text-sm text-muted hover:text-fg">See all</Link>
      </div>
      {children}
    </section>
  );
}

export function NoteStatusDot({ status }: { status: NoteStatus }) {
  return <span className="kb-status" data-status={status}>{NOTE_STATUSES.find((s) => s.id === status)?.label}</span>;
}

type Shared = { notes: KbNote[]; gmap: Map<string, KbGroup> };

function NoteCards({ notes, gmap }: Shared) {
  const { tz } = useSession();
  return (
    <div className="kb-cards">
      {notes.map((n) => (
        <article key={n.id} className="kb-card">
          <Link href={`/p/${n.id}`} className="kb-card-link" aria-label={n.title || "Untitled"} />
          {n.image ? <img src={n.image} alt="" loading="lazy" className="kb-thumb" /> : <p className="kb-excerpt">{n.preview || <span className="text-faint">Nothing written yet</span>}</p>}
          <div className="kb-card-foot">
            <div className="flex items-start gap-1">
              <h3 className="min-w-0 flex-1 truncate font-medium">{n.icon && <span className="mr-1.5">{n.icon}</span>}{n.title || "Untitled"}</h3>
              <NoteActions note={n} />
            </div>
            <div className="mt-1 flex items-center gap-2 text-xs text-muted">
              <NoteStatusDot status={n.status} />
              {n.archived && <span className="chip bg-subtle text-muted">Archived</span>}
              <span className="min-w-0 flex-1 truncate text-right">{n.notebook_id ? gmap.get(n.notebook_id)?.name : relative(n.updated_at, tz)}</span>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

function NoteList({ notes, gmap }: Shared) {
  const { tz, userMap } = useSession();
  return (
    <div className="panel kb-list">
      {notes.map((n) => (
        <div key={n.id} className="kb-row">
          <Link href={`/p/${n.id}`} className="kb-card-link" aria-label={n.title || "Untitled"} />
          <span className="flex w-5 shrink-0 justify-center text-faint">{n.icon ?? <StickyNote size={15} />}</span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2"><span className="truncate font-medium">{n.title || "Untitled"}</span>{n.archived && <span className="chip bg-subtle text-muted">Archived</span>}</div>
            {n.preview && <div className="truncate text-xs text-muted">{n.preview}</div>}
          </div>
          <span className="w-[190px] shrink-0 truncate text-sm text-muted max-lg:hidden">{[n.notebook_id && gmap.get(n.notebook_id)?.name, ...n.topics.map((t) => `#${gmap.get(t)?.name}`)].filter(Boolean).join("  ")}</span>
          <span className="w-[92px] shrink-0 text-xs max-sm:hidden"><NoteStatusDot status={n.status} /></span>
          <span className="flex w-[110px] shrink-0 items-center gap-1.5 text-xs text-muted max-md:hidden"><Avatar user={userMap.get(n.updated_by ?? "")} size={16} />{relative(n.updated_at, tz)}</span>
          <NoteActions note={n} />
        </div>
      ))}
    </div>
  );
}

function NoteActions({ note }: { note: KbNote }) {
  const { run } = useAction();
  return (
    <span className="kb-actions relative z-[2] flex shrink-0 items-center">
      <button className="icon-btn" data-saved={note.saved || undefined} title={note.saved ? "Remove from Saved" : "Save for yourself"} aria-label={note.saved ? "Remove from Saved" : "Save"} onClick={() => run(() => toggleFavorite("note", note.id))}>
        <Bookmark size={15} className={cx(note.saved && "fill-[var(--accent-icon)] text-[var(--accent-icon)]")} />
      </button>
      {note.canEdit && (
        <Popover align="end" trigger={({ toggle }) => <button className="icon-btn" title="More" aria-label="More" onClick={toggle}><MoreHorizontal size={15} /></button>}>
          {(close) => (
            <>
              {NOTE_STATUSES.filter((s) => s.id !== note.status).map((s) => <MenuItem key={s.id} onClick={() => { close(); run(() => updateNote(note.id, { status: s.id })); }}>Move to {s.label}</MenuItem>)}
              <div className="my-1 border-t border-line" />
              <MenuItem icon={note.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />} onClick={() => { close(); run(() => updateNote(note.id, { archived: !note.archived })); }}>{note.archived ? "Take out of the archive" : "Archive"}</MenuItem>
              <MenuItem icon={<Trash2 size={14} />} danger onClick={() => { close(); run(() => trashPage(note.id)); }}>Move to trash</MenuItem>
            </>
          )}
        </Popover>
      )}
    </span>
  );
}

/** Notebooks stand on a shelf: a coloured spine, then what's inside. */
function Notebooks({ groups, notes, onNew }: { groups: KbGroup[]; notes: KbNote[]; onNew: () => void }) {
  const list = groups.filter((g) => g.kind === "notebook");
  return (
    <div className="kb-shelf">
      {list.map((g) => (
        <Link key={g.id} href={`/kb/group/${g.id}`} className="kb-book">
          <span className="kb-spine" style={{ background: fillOf(g.color).background }} />
          <span className="min-w-0 flex-1 px-3.5 py-3">
            <span className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate font-medium">{g.icon && <span className="mr-1.5">{g.icon}</span>}{g.name}</span><span className="kb-count">{g.count}</span></span>
            <span className="mt-1.5 block space-y-0.5 text-xs text-muted">
              {notes.filter((n) => !n.archived && n.notebook_id === g.id).slice(0, 2).map((n) => <span key={n.id} className="block truncate">{n.title || "Untitled"}</span>)}
              {!g.count && <span className="block">Empty</span>}
            </span>
          </span>
        </Link>
      ))}
      <button className="kb-new" onClick={onNew}><Plus size={15} />New notebook</button>
    </div>
  );
}

function Topics({ groups, onNew }: { groups: KbGroup[]; onNew: () => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {groups.filter((g) => g.kind === "topic").map((g) => (
        <Link key={g.id} href={`/kb/group/${g.id}`} className="kb-topic">
          {g.icon ? <span>{g.icon}</span> : <span className="h-2 w-2 rounded-full" style={{ background: g.color }} />}{g.name}<span className="kb-count">{g.count}</span>
        </Link>
      ))}
      <button className="kb-topic kb-topic-new" onClick={onNew}><Plus size={14} />New topic</button>
    </div>
  );
}
