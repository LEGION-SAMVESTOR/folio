"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  BadgeCheck, ChevronRight, Copy, Database, Download, FileText, History, Image as ImageIcon, Link2, Lock, MessageSquare, MoreHorizontal,
  Plus, Share2, Smile, Star, Trash2, Unlock,
} from "lucide-react";
import { Avatar, AvatarStack, cx, MenuItem, Modal, Popover, useAction } from "@/components/ui";
import { useSession } from "@/components/session";
import { Comments } from "@/components/worklog/Comments";
import { PresenceBar, type Presence } from "@/components/editor/CollabEditor";
import { pushRecent } from "@/components/shell/QuickFind";
import { DatabaseView, RowProperties } from "@/components/database/DatabaseView";
import { uploadFile } from "@/components/editor/EditorMenus";
import {
  createPage, duplicatePage, pagePermissions, pageSnapshots, restoreSnapshot, setPagePermission, setPrivate, trashPage, updatePage,
} from "@/app/actions/pages";
import { toggleFavorite } from "@/app/actions/social";
import type { CommentRow } from "@/app/actions/social";
import type { DatabaseData } from "@/lib/dbtypes";
import type { Level, Page } from "@/lib/types";
import { dateTime, relative } from "@/lib/time";
import type { FolioPartialBlock } from "@/components/editor/schema";

const CollabEditor = dynamic(() => import("@/components/editor/CollabEditor").then((m) => m.CollabEditor), {
  ssr: false, loading: () => <div className="h-24" />,
});

const EMOJIS = "📄 📝 📌 📎 📚 📖 🗂️ 📁 📊 📈 📅 🗓️ ✅ ☑️ 🎯 🚀 💡 🔥 ⭐ 🏁 🧭 🧩 🛠️ ⚙️ 🔧 🧪 🔒 🔑 💬 📣 🎨 🖼️ 🎬 🎧 🛒 💰 💳 🧾 🏢 🏠 🌍 ✈️ 🍀 🌱 🌈 ☀️ 🌙 ❤️ 💙 💚 💛 🧡 💜 👋 🙌 👍 🤝 👀 🧠 🤖 🐞 📦 🗃️ 🧰 📋 🖊️ ✏️ 🔖 🏷️ ⏱️ ⏳ 📞 ✉️ 📬 🔔 🎉 🏆 🥇".split(" ");
const COVERS = [
  "linear-gradient(135deg,#f6d365,#fda085)", "linear-gradient(135deg,#a1c4fd,#c2e9fb)", "linear-gradient(135deg,#d4fc79,#96e6a1)",
  "linear-gradient(135deg,#fbc2eb,#a6c1ee)", "linear-gradient(135deg,#667eea,#764ba2)", "linear-gradient(135deg,#43cea2,#185a9d)",
  "linear-gradient(135deg,#ff9a9e,#fecfef)", "linear-gradient(135deg,#232526,#414345)", "#e9e5e3", "#d3e5ef", "#dbeddb", "#fdecc8",
];

type Crumb = Pick<Page, "id" | "title" | "icon" | "kind">;

export function PageView({ page, level, crumbs, childPages, comments, backlinks, favorite, views, database, rowContext }: {
  page: Page; level: Level; crumbs: Crumb[]; childPages: { id: string; title: string; icon: string | null; kind: string }[];
  comments: CommentRow[]; backlinks: { id: string; title: string; icon: string | null }[]; favorite: boolean;
  views: { count: number; recent: { user_id: string; at: number }[] }; database: DatabaseData | null; rowContext: DatabaseData | null;
}) {
  const { me, userMap, tz } = useSession();
  const router = useRouter();
  const { run } = useAction();
  const canEdit = (level === "edit" || level === "full") && !page.locked;
  const canFull = level === "full";
  const canComment = level !== "view";
  const [presence, setPresence] = useState<Presence>([]);
  const onPresence = useCallback((p: Presence) => setPresence(p), []);
  const [title, setTitle] = useState(page.title);
  useEffect(() => setTitle(page.title), [page.title]);
  useEffect(() => { pushRecent({ href: `/p/${page.id}`, title: page.title || "Untitled", kind: page.kind, icon: page.icon }); }, [page.id, page.title, page.kind, page.icon]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [restore, setRestore] = useState<FolioPartialBlock[] | null>(null);
  const editorApi = useRef<{ getMarkdown: () => Promise<string>; getHTML: () => Promise<string> } | null>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const row = rowContext?.rows[0];

  useEffect(() => {
    const el = titleRef.current;
    if (el) { el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; }
  }, [title]);

  const saveTitle = () => { if (title !== page.title) run(() => updatePage(page.id, { title })); };
  const font = page.font === "serif" ? "font-serif" : page.font === "mono" ? "font-mono" : "";

  async function exportAs(fmt: "md" | "html") {
    if (!editorApi.current) return;
    const body = fmt === "md" ? `# ${page.title}\n\n${await editorApi.current.getMarkdown()}` : `<!doctype html><meta charset="utf-8"><title>${page.title}</title><h1>${page.title}</h1>${await editorApi.current.getHTML()}`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([body], { type: fmt === "md" ? "text/markdown" : "text/html" }));
    a.download = `${page.title || "Untitled"}.${fmt}`;
    a.click();
  }

  const verified = page.verified_until && page.verified_until > Date.now();

  return (
    <div className={cx("min-h-full", page.small_text && "text-[14px]")}>
      {/* top bar */}
      <div className="no-print sticky top-0 z-20 flex h-11 items-center gap-2 bg-bg/90 px-3 backdrop-blur">
        <nav className="flex min-w-0 flex-1 items-center gap-0.5 text-sm">
          {crumbs.map((c, i) => (
            <span key={c.id} className="flex min-w-0 items-center gap-0.5">
              {i > 0 && <ChevronRight size={13} className="shrink-0 text-faint" />}
              <Link href={`/p/${c.id}`} className="truncate rounded px-1.5 py-0.5 hover:bg-hover">{c.icon ?? ""} {c.title || "Untitled"}</Link>
            </span>
          ))}
          {page.locked ? <span className="chip ml-2 bg-subtle text-muted"><Lock size={11} />Locked</span> : null}
          {level === "view" && <span className="chip ml-2 bg-subtle text-muted">View only</span>}
          {verified ? <span className="chip ml-2 bg-[color-mix(in_srgb,var(--success)_15%,transparent)] text-[var(--success)]"><BadgeCheck size={12} />Verified</span> : null}
        </nav>
        <PresenceBar presence={presence} selfId={me.id} />
        <span className="hidden text-xs text-faint md:inline">Edited {relative(page.updated_at, tz)}</span>
        {canFull && <ShareMenu page={page} />}
        <button className="icon-btn" title="Version history" onClick={() => setHistoryOpen(true)}><History size={16} /></button>
        <button className="icon-btn" title={favorite ? "Remove from favorites" : "Add to favorites"} onClick={() => run(() => toggleFavorite("page", page.id))}>
          <Star size={16} className={favorite ? "fill-[var(--warning)] text-[var(--warning)]" : ""} />
        </button>
        <Popover width={260} align="end" trigger={({ toggle }) => <button className="icon-btn" onClick={toggle}><MoreHorizontal size={16} /></button>}>
          {(close) => (
            <>
              <div className="flex gap-1 p-1">
                {(["sans", "serif", "mono"] as const).map((f) => (
                  <button key={f} disabled={!canEdit} onClick={() => run(() => updatePage(page.id, { font: f }))}
                    className={cx("flex flex-1 flex-col items-center rounded-md py-1.5 hover:bg-hover", page.font === f && "bg-active text-accent")}>
                    <span className={cx("text-xl", f === "serif" && "font-serif", f === "mono" && "font-mono")}>Ag</span>
                    <span className="text-[11px] capitalize text-muted">{f === "sans" ? "Default" : f}</span>
                  </button>
                ))}
              </div>
              <MenuItem disabled={!canEdit} right={<Toggle on={!!page.small_text} />} onClick={() => run(() => updatePage(page.id, { small_text: page.small_text ? 0 : 1 }))}>Small text</MenuItem>
              <MenuItem disabled={!canEdit} right={<Toggle on={!!page.full_width} />} onClick={() => run(() => updatePage(page.id, { full_width: page.full_width ? 0 : 1 }))}>Full width</MenuItem>
              {canFull && <MenuItem icon={page.locked ? <Unlock size={14} /> : <Lock size={14} />} onClick={() => { close(); run(() => updatePage(page.id, { locked: page.locked ? 0 : 1 })); }}>{page.locked ? "Unlock page" : "Lock page"}</MenuItem>}
              {canEdit && page.kind === "page" && (
                <MenuItem icon={<BadgeCheck size={14} />} onClick={() => { close(); run(() => updatePage(page.id, { verified_until: verified ? null : Date.now() + 90 * 86400000 }), verified ? "Verification removed" : "Verified for 90 days"); }}>
                  {verified ? "Remove verification" : "Verify page (90 days)"}
                </MenuItem>
              )}
              <div className="my-1 border-t border-line" />
              <MenuItem icon={<Link2 size={14} />} onClick={() => { close(); navigator.clipboard?.writeText(location.href); }}>Copy link</MenuItem>
              {canEdit && <MenuItem icon={<Copy size={14} />} onClick={async () => { close(); const id = await run(() => duplicatePage(page.id)); if (id) router.push(`/p/${id}`); }}>Duplicate</MenuItem>}
              {page.kind !== "database" && <MenuItem icon={<Download size={14} />} onClick={() => { close(); exportAs("md"); }}>Export Markdown</MenuItem>}
              {page.kind !== "database" && <MenuItem icon={<Download size={14} />} onClick={() => { close(); exportAs("html"); }}>Export HTML</MenuItem>}
              <MenuItem icon={<FileText size={14} />} onClick={() => { close(); setTimeout(() => window.print(), 50); }}>Print / Save as PDF</MenuItem>
              {canFull && page.kind !== "row" && (
                <MenuItem onClick={() => { close(); run(() => setPrivate(page.id, page.visibility !== "private")); }}>
                  {page.visibility === "private" ? "Move to Workspace" : "Move to Private"}
                </MenuItem>
              )}
              {canEdit && (
                <>
                  <div className="my-1 border-t border-line" />
                  <MenuItem icon={<Trash2 size={14} />} danger onClick={async () => {
                    close();
                    const ok = await run(() => trashPage(page.id), "Moved to trash");
                    if (ok !== undefined) router.push(page.parent_id ? `/p/${page.parent_id}` : "/");
                  }}>Move to trash</MenuItem>
                </>
              )}
              <div className="px-2 py-1.5 text-[11px] leading-relaxed text-faint">
                Created by {userMap.get(page.created_by ?? "")?.name ?? "someone"} · {dateTime(page.created_at, tz)}<br />
                Last edited by {userMap.get(page.updated_by ?? "")?.name ?? "someone"} · {dateTime(page.updated_at, tz)}
                {views.count > 0 && <><br />Viewed {views.count} times</>}
              </div>
            </>
          )}
        </Popover>
      </div>

      {/* cover */}
      {page.cover && (
        <div className="group/cover relative h-[30vh] max-h-[280px] min-h-[160px] w-full" style={page.cover.startsWith("/") ? { backgroundImage: `url(${page.cover})`, backgroundSize: "cover", backgroundPosition: "center" } : { background: page.cover }}>
          {canEdit && (
            <div className="no-print absolute bottom-3 right-3 flex gap-1 opacity-0 group-hover/cover:opacity-100">
              <CoverPicker pageId={page.id} label="Change cover" />
              <button className="btn bg-bg/90 text-xs" onClick={() => run(() => updatePage(page.id, { cover: null }))}>Remove</button>
            </div>
          )}
        </div>
      )}

      <div className={cx("mx-auto px-6 md:px-24", page.full_width || page.kind === "database" ? "max-w-none" : "max-w-[900px]", font)}>
        <div className={cx("group/head relative", page.cover ? "-mt-10" : "pt-16")}>
          {page.icon && (
            <IconPicker pageId={page.id} disabled={!canEdit} trigger={(t) => <button onClick={t} className="relative z-10 mb-2 rounded-lg text-[64px] leading-none hover:bg-hover">{page.icon}</button>} />
          )}
          {canEdit && (
            <div className="no-print mb-1 flex h-7 gap-1 text-sm text-faint opacity-0 transition group-hover/head:opacity-100">
              {!page.icon && <IconPicker pageId={page.id} trigger={(t) => <button className="btn text-faint" onClick={t}><Smile size={14} />Add icon</button>} />}
              {!page.cover && <CoverPicker pageId={page.id} label="Add cover" plain />}
              <a href="#comments" className="btn text-faint"><MessageSquare size={14} />Comment</a>
            </div>
          )}
          <textarea
            ref={titleRef} rows={1} readOnly={!canEdit} value={title} placeholder="Untitled"
            onChange={(e) => setTitle(e.target.value.replace(/\n/g, ""))} onBlur={saveTitle}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }}
            className={cx("w-full resize-none overflow-hidden bg-transparent text-[40px] font-bold leading-tight outline-none placeholder:text-[var(--fg-faint)]", font)}
          />
        </div>

        {rowContext && row && (
          <div className="mb-2 border-b border-line pb-3">
            <div className="mb-1 text-xs text-faint">In <Link href={`/p/${rowContext.id}`} className="underline">{rowContext.icon} {rowContext.title || "Untitled database"}</Link></div>
            <RowProperties data={rowContext} row={row} />
          </div>
        )}

        {database ? (
          <div className="mt-4 pb-16"><DatabaseView data={database} /></div>
        ) : (
          <div className="-mx-[var(--bn-pad)] mt-2">
            <CollabEditor
              docName={`page:${page.id}`} editable={canEdit} onPresence={onPresence} restoreBlocks={restore}
              onReady={(api) => { editorApi.current = api; }}
              placeholder={canEdit ? "Type '/' for commands, '@' to mention" : ""}
            />
          </div>
        )}

        {page.kind === "page" && (childPages.length > 0 || canEdit) && (
          <div className="no-print mt-6 flex flex-col">
            {childPages.map((c) => (
              <Link key={c.id} href={`/p/${c.id}`} className="flex items-center gap-2 rounded px-1 py-1 text-[15px] hover:bg-hover">
                <span className="w-5 text-center">{c.icon ?? (c.kind === "database" ? <Database size={15} className="text-faint" /> : <FileText size={15} className="text-faint" />)}</span>
                <span className="border-b border-line">{c.title || "Untitled"}</span>
              </Link>
            ))}
            {canEdit && (
              <div className="flex gap-1">
                <button className="btn justify-start text-faint" onClick={async () => { const id = await run(() => createPage({ parentId: page.id })); if (id) router.push(`/p/${id}`); }}><Plus size={14} />Sub-page</button>
                <button className="btn justify-start text-faint" onClick={async () => { const id = await run(() => createPage({ parentId: page.id, kind: "database", title: "Untitled database" })); if (id) router.push(`/p/${id}`); }}><Database size={14} />Database</button>
              </div>
            )}
          </div>
        )}

        {backlinks.length > 0 && (
          <div className="no-print mt-8 text-sm">
            <div className="mb-1 text-xs font-medium text-faint">{backlinks.length} backlink{backlinks.length > 1 ? "s" : ""}</div>
            {backlinks.map((b) => <Link key={b.id} href={`/p/${b.id}`} className="block rounded px-1 py-0.5 text-muted hover:bg-hover">↗ {b.icon} {b.title || "Untitled"}</Link>)}
          </div>
        )}

        <div id="comments" className="no-print mb-24 mt-10 border-t border-line pt-6">
          <Comments targetType="page" targetId={page.id} initial={comments} canComment={canComment} />
          {views.count > 0 && (
            <div className="mt-6 flex items-center gap-2 text-xs text-faint">
              Viewed {views.count} {views.count === 1 ? "time" : "times"} · recently by <AvatarStack users={views.recent.map((v) => userMap.get(v.user_id))} size={18} max={6} />
            </div>
          )}
        </div>
      </div>

      <HistoryModal open={historyOpen} onClose={() => setHistoryOpen(false)} pageId={page.id} canRestore={canEdit && !database}
        onRestore={(blocks) => { setRestore(blocks); setHistoryOpen(false); }} />
    </div>
  );
}

function Toggle({ on }: { on: boolean }) {
  return <span className={cx("relative inline-block h-4 w-7 rounded-full transition", on ? "bg-accent" : "bg-[var(--border-strong)]")}><span className={cx("absolute top-0.5 h-3 w-3 rounded-full bg-white transition", on ? "left-3.5" : "left-0.5")} /></span>;
}

function IconPicker({ pageId, trigger, disabled }: { pageId: string; trigger: (toggle: () => void) => React.ReactNode; disabled?: boolean }) {
  const { run } = useAction();
  const [custom, setCustom] = useState("");
  return (
    <Popover width={320} disabled={disabled} trigger={({ toggle }) => <>{trigger(toggle)}</>}>
      {(close) => (
        <div className="p-1">
          <div className="mb-1 flex gap-1">
            <input className="input h-7 flex-1" placeholder="Paste any emoji…" value={custom} onChange={(e) => setCustom(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && custom.trim()) { close(); run(() => updatePage(pageId, { icon: [...custom.trim()].slice(0, 2).join("") })); } }} />
            <button className="btn h-7 text-muted" onClick={() => { close(); run(() => updatePage(pageId, { icon: null })); }}>Remove</button>
          </div>
          <div className="grid grid-cols-10 gap-0.5">
            {EMOJIS.map((e) => <button key={e} className="rounded p-1 text-xl hover:bg-hover" onClick={() => { close(); run(() => updatePage(pageId, { icon: e })); }}>{e}</button>)}
          </div>
        </div>
      )}
    </Popover>
  );
}

function CoverPicker({ pageId, label, plain }: { pageId: string; label: string; plain?: boolean }) {
  const { run } = useAction();
  return (
    <Popover width={300} trigger={({ toggle }) => <button className={cx("btn text-xs", plain ? "text-faint" : "bg-bg/90")} onClick={toggle}><ImageIcon size={14} />{label}</button>}>
      {(close) => (
        <div className="p-1">
          <div className="grid grid-cols-4 gap-1">
            {COVERS.map((c) => <button key={c} className="h-12 rounded-md ring-1 ring-[var(--border)] hover:opacity-80" style={{ background: c }} onClick={() => { close(); run(() => updatePage(pageId, { cover: c })); }} />)}
          </div>
          <label className="btn mt-2 w-full cursor-pointer justify-center">
            Upload image
            <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const url = await run(() => uploadFile(f));
              if (url) { close(); run(() => updatePage(pageId, { cover: url })); }
            }} />
          </label>
        </div>
      )}
    </Popover>
  );
}

function ShareMenu({ page }: { page: Page }) {
  const { users, userMap } = useSession();
  const { run } = useAction();
  const [perms, setPerms] = useState<{ user_id: string; level: Level }[] | null>(null);
  const load = () => pagePermissions(page.id).then(setPerms);
  const everyone = perms?.find((p) => p.user_id === "*");
  const set = async (userId: string, level: Level | null) => { await run(() => setPagePermission(page.id, userId, level)); load(); };
  const LEVELS: { id: Level; label: string }[] = [{ id: "full", label: "Full access" }, { id: "edit", label: "Can edit" }, { id: "comment", label: "Can comment" }, { id: "view", label: "Can view" }];
  return (
    <Popover width={380} align="end" onOpen={load} trigger={({ toggle }) => <button className="btn h-7" onClick={toggle}><Share2 size={14} />Share</button>}>
      <div className="flex flex-col gap-2 p-2 text-sm">
        <div className="font-medium">Who can access “{page.title || "Untitled"}”</div>
        {page.visibility === "private" ? (
          <div className="text-xs text-muted">This page is in your Private section. Only you, plus anyone you add below, can open it.</div>
        ) : (
          <label className="flex items-center justify-between gap-2">
            <span>Everyone in the office</span>
            <select className="input h-7 w-[140px]" value={everyone?.level ?? "full"} onChange={(e) => set("*", e.target.value === "full" ? null : (e.target.value as Level))}>
              {LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              <option value="none">No access</option>
            </select>
          </label>
        )}
        <div className="border-t border-line pt-2 text-xs text-faint">People (overrides the setting above; sub-pages inherit)</div>
        {perms?.filter((p) => p.user_id !== "*").map((p) => (
          <div key={p.user_id} className="flex items-center gap-2">
            <Avatar user={userMap.get(p.user_id)} size={20} /><span className="flex-1">{userMap.get(p.user_id)?.name ?? "Unknown"}</span>
            <select className="input h-7 w-[140px]" value={p.level} onChange={(e) => set(p.user_id, e.target.value === "remove" ? null : (e.target.value as Level))}>
              {LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              <option value="none">No access</option>
              <option value="remove">Remove</option>
            </select>
          </div>
        ))}
        <select className="input h-8" value="" onChange={(e) => e.target.value && set(e.target.value, "edit")}>
          <option value="">+ Add a person…</option>
          {users.filter((u) => u.active && !perms?.some((p) => p.user_id === u.id)).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </div>
    </Popover>
  );
}

function HistoryModal({ open, onClose, pageId, canRestore, onRestore }: { open: boolean; onClose: () => void; pageId: string; canRestore: boolean; onRestore: (b: FolioPartialBlock[]) => void }) {
  const { userMap, tz } = useSession();
  const { run } = useAction();
  const [list, setList] = useState<{ id: number; created_at: number; created_by: string | null; text: string }[] | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => {
    if (!open) return;
    setList(null);
    pageSnapshots(pageId).then((l) => { setList(l); setSel(l[0]?.id ?? null); });
  }, [open, pageId]);
  const cur = list?.find((s) => s.id === sel);
  return (
    <Modal open={open} onClose={onClose} title="Version history" width={860}>
      <div className="flex h-[60vh]">
        <div className="flex-1 overflow-auto whitespace-pre-wrap border-r border-line p-5 text-sm leading-relaxed">
          {!list ? "Loading…" : !list.length ? <span className="text-muted">No saved versions yet. Folio saves a version at most every 10 minutes while a page is being edited.</span> : cur?.text || <span className="text-faint">(empty)</span>}
        </div>
        <div className="flex w-[260px] flex-col overflow-auto p-2">
          {list?.map((s) => (
            <button key={s.id} onClick={() => setSel(s.id)} className={cx("flex flex-col items-start rounded-md px-2 py-1.5 text-left text-sm hover:bg-hover", sel === s.id && "bg-active")}>
              <span className="font-medium">{dateTime(s.created_at, tz)}</span>
              <span className="flex items-center gap-1 text-xs text-muted"><Avatar user={userMap.get(s.created_by ?? "")} size={14} />{userMap.get(s.created_by ?? "")?.name ?? "Unknown"}</span>
            </button>
          ))}
          {canRestore && sel !== null && (
            <button className="btn btn-primary mt-auto justify-center" onClick={async () => {
              const blocks = await run(() => restoreSnapshot(pageId, sel), "Version restored");
              if (blocks) onRestore(blocks);
            }}>Restore this version</button>
          )}
        </div>
      </div>
    </Modal>
  );
}
