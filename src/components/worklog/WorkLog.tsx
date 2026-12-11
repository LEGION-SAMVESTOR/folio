"use client";
import { inkOf } from "@/lib/appearance";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { Clock3, History, MoreHorizontal, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { Avatar, cx, MenuItem, Modal, Popover, useAction } from "../ui";
import { useSession } from "../session";
import { BlockRenderer } from "../editor/BlockRenderer";
import type { EntryEditorHandle } from "../editor/EntryEditor";
import { addEntry, deleteEntry, editEntry, entryRevisions, restoreEntry } from "@/app/actions/work";
import { ENTRY_TYPES, type Entry } from "@/lib/types";
import { dateTime, dayKey, dayLabel, minutesLabel, parseDuration, timeOfDay } from "@/lib/time";
import { slideIn } from "@/lib/motion";
import { EntryTypeChip } from "./chips";
import { EntryGallery, ImageAttachments, imageFiles, uploadImage } from "./EntryImages";

const parseImages = (s: string | undefined) => { try { const v = JSON.parse(s || "[]"); return Array.isArray(v) ? (v as string[]) : []; } catch { return []; } };

const EntryEditor = dynamic(() => import("../editor/EntryEditor").then((m) => m.EntryEditor), {
  ssr: false,
  loading: () => <div className="h-[60px] rounded-md bg-subtle" />,
});

type E = Entry & { revisions: number };

export function WorkLog({ taskId, entries, canEdit, canManage }: { taskId: string; entries: E[]; canEdit: boolean; canManage: boolean }) {
  const { tz, timeTracking } = useSession();
  const groups = useMemo(() => {
    const m = new Map<string, E[]>();
    for (const e of entries) {
      const k = dayKey(e.created_at, tz);
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(e);
    }
    return [...m.entries()];
  }, [entries, tz]);
  const live = entries.filter((e) => !e.deleted_at);
  const total = live.reduce((s, e) => s + (e.minutes ?? 0), 0);

  return (
    <div>
      <div className="mb-3 flex items-baseline gap-3">
        <h2 className="section-title">Work log</h2>
        <span className="text-sm text-faint">{live.length} {live.length === 1 ? "entry" : "entries"}{timeTracking && total ? ` · ${minutesLabel(total)} logged` : ""}</span>
      </div>
      {canEdit ? <Composer taskId={taskId} /> : (
        <div className="mb-4 rounded-lg border border-dashed border-line px-4 py-3 text-sm text-muted">
          You're viewing this task. Only its creator and assignees can add entries. Use comments below to ask a question.
        </div>
      )}
      <div className="mt-6 flex flex-col gap-6">
        {groups.map(([day, list]) => (
          <section key={day}>
            <div className="sticky top-0 z-10 -mx-1 mb-2 bg-bg/95 px-1 py-1 text-xs font-semibold uppercase tracking-wide text-muted backdrop-blur">
              {dayLabel(day, tz)}
            </div>
            <div className="relative flex flex-col gap-3 border-l-2 border-line pl-5">
              {list.map((e) => <EntryCard key={e.id} e={e} canEdit={canEdit} canManage={canManage} />)}
            </div>
          </section>
        ))}
        {!entries.length && <div className="text-sm text-muted">No entries yet{canEdit ? " — add the first one above." : "."}</div>}
      </div>
    </div>
  );
}

function Composer({ taskId, entry, onDone }: { taskId: string; entry?: E; onDone?: () => void }) {
  const ref = useRef<EntryEditorHandle>(null);
  const { run, pending } = useAction();
  const { timeTracking } = useSession();
  const [images, setImages] = useState<string[]>(parseImages(entry?.images));
  const [uploading, setUploading] = useState(0);
  async function addFiles(files: File[]) {
    if (!files.length) return;
    setUploading((n) => n + files.length);
    for (const f of files) {
      const name = await run(() => uploadImage(f));
      setUploading((n) => n - 1);
      if (typeof name === "string") setImages((l) => [...l, name]);
    }
  }
  const [type, setType] = useState<string>(entry?.type ?? "update");
  const [time, setTime] = useState(entry?.minutes ? minutesLabel(entry.minutes) : "");
  const [key, setKey] = useState(0);
  const parsed = parseDuration(time);

  async function submit() {
    const c = ref.current?.getContent();
    if (!c || (c.empty && !images.length)) return;
    if (uploading) return run(async () => { throw new Error("Wait for the images to finish uploading"); });
    if (timeTracking && time && parsed === null) return run(async () => { throw new Error("Time spent: use e.g. 45m, 1h 30m or 1.5h"); });
    const input = { content: c.json, text: c.text, type, minutes: timeTracking ? parsed : entry?.minutes ?? null, images };
    const ok = entry ? await run(() => editEntry(entry.id, input).then(() => true)) : await run(() => addEntry(taskId, input));
    if (ok) {
      if (entry) onDone?.();
      else { setTime(""); setType("update"); setImages([]); setKey((k) => k + 1); }
    }
  }

  return (
    <div className="entry-composer panel rounded-[var(--radius-lg)] border border-line bg-card p-3 shadow-[var(--shadow-sm)] transition-colors duration-[var(--dur-fast)] focus-within:border-[var(--accent)]"
      onPasteCapture={(ev) => { const files = imageFiles(ev.clipboardData?.files); if (files.length) { ev.preventDefault(); ev.stopPropagation(); addFiles(files); } }}
      onDragOver={(ev) => { if (ev.dataTransfer.types.includes("Files")) ev.preventDefault(); }}
      onDropCapture={(ev) => { const files = imageFiles(ev.dataTransfer?.files); if (files.length) { ev.preventDefault(); ev.stopPropagation(); addFiles(files); } }}>
      <EntryEditor key={key} ref={ref} initial={entry?.content} onSubmit={submit} />
      {(images.length > 0 || uploading > 0) && <div className="mt-2"><ImageAttachments images={images} uploading={uploading} onRemove={(n) => setImages((l) => l.filter((x) => x !== n))} onPick={addFiles} /></div>}
      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-line pt-2">
        <div className="flex gap-1">
          {ENTRY_TYPES.map((t) => (
            <button key={t.id} type="button" onClick={() => setType(t.id)}
              className={cx("chip cursor-pointer border", type === t.id ? "border-transparent" : "border-line bg-transparent text-muted")}
              style={type === t.id ? { background: t.color + "22", color: inkOf(t.color) } : undefined}>
              {t.label}
            </button>
          ))}
        </div>
        {!images.length && !uploading && <ImageAttachments images={[]} uploading={0} onRemove={() => {}} onPick={addFiles} />}
        {timeTracking && (
          <label className="flex items-center gap-1 text-sm text-muted">
            <Clock3 size={14} />
            <input className="input h-7 w-24" placeholder="time spent" value={time} onChange={(e) => setTime(e.target.value)} />
            {time && parsed !== null && <span className="text-xs text-faint">= {minutesLabel(parsed)}</span>}
          </label>
        )}
        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs text-faint max-sm:hidden">Ctrl+Enter</span>
          {onDone && <button className="btn" onClick={onDone}>Cancel</button>}
          <button className="btn btn-primary" disabled={pending} onClick={submit}>{entry ? "Save changes" : "Add entry"}</button>
        </div>
      </div>
      {!entry && <div className="mt-1.5 text-[11px] text-faint">Saved with today's date, the current time and your name. Paste or drop images straight in.</div>}
    </div>
  );
}

function EntryCard({ e, canEdit, canManage }: { e: E; canEdit: boolean; canManage: boolean }) {
  const { userMap, me, tz, timeTracking } = useSession();
  const { run } = useAction();
  const [editing, setEditing] = useState(false);
  // an entry that has only just been written settles into the list
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (Date.now() - e.created_at < 6000) slideIn(box.current, "above"); }, [e.created_at]);
  const imgs = parseImages(e.images);
  const [history, setHistory] = useState(false);
  const author = userMap.get(e.author_id);
  const mine = e.author_id === me.id;

  if (e.deleted_at) {
    return (
      <div className="relative rounded-md border border-dashed border-line px-3 py-2 text-sm text-faint">
        <Dot color="var(--border-strong)" />
        Entry by {author?.name ?? "someone"} from {timeOfDay(e.created_at, tz)} was removed by {userMap.get(e.deleted_by ?? "")?.name ?? "someone"} · {dateTime(e.deleted_at, tz)}
        {(mine || canManage) && <button className="ml-2 inline-flex items-center gap-1 text-accent hover:underline" onClick={() => run(() => restoreEntry(e.id))}><RotateCcw size={12} />Restore</button>}
      </div>
    );
  }

  return (
    <div ref={box} className="group relative">
      <Dot color={author?.color ?? "#999"} />
      <div className="mb-1 flex flex-wrap items-center gap-2 text-sm">
        <Avatar user={author} size={20} />
        <span className="font-medium">{author?.name ?? "Someone"}</span>
        <span className="text-faint" title={dateTime(e.created_at, tz)}>{timeOfDay(e.created_at, tz)}</span>
        {e.type !== "update" && <EntryTypeChip type={e.type} />}
        {timeTracking && e.minutes ? <span className="chip bg-subtle text-muted"><Clock3 size={11} />{minutesLabel(e.minutes)}</span> : null}
        {e.edited_at && (
          <button className="text-xs text-faint hover:underline" onClick={() => setHistory(true)} title="See earlier versions">
            · edited {dateTime(e.edited_at, tz)}
          </button>
        )}
        <span className="ml-auto opacity-0 group-hover:opacity-100">
          <Popover align="end" trigger={({ toggle }) => <button title="More options" className="icon-btn" onClick={toggle}><MoreHorizontal size={15} /></button>}>
            {(close) => (
              <>
                {mine && canEdit && <MenuItem icon={<Pencil size={14} />} onClick={() => { close(); setEditing(true); }}>Edit</MenuItem>}
                <MenuItem icon={<History size={14} />} onClick={() => { close(); setHistory(true); }}>Version history{e.revisions ? ` (${e.revisions})` : ""}</MenuItem>
                {(mine || canManage) && <MenuItem icon={<Trash2 size={14} />} danger onClick={() => { close(); run(() => deleteEntry(e.id)); }}>Remove</MenuItem>}
              </>
            )}
          </Popover>
        </span>
      </div>
      {editing ? (
        <Composer taskId={e.task_id} entry={e} onDone={() => setEditing(false)} />
      ) : (
        <div className="entry-card text-[15px] leading-[var(--leading)]">{e.text || e.content.includes('"type') ? <BlockRenderer json={e.content} fallback={<p className="whitespace-pre-wrap">{e.text}</p>} /> : null}<EntryGallery images={imgs} /></div>
      )}
      {history && <RevisionsModal entry={e} onClose={() => setHistory(false)} />}
    </div>
  );
}

function Dot({ color }: { color: string }) {
  return <span className="absolute -left-[27px] top-[7px] h-2.5 w-2.5 rounded-full border-2 border-[var(--bg)]" style={{ background: color }} />;
}

function RevisionsModal({ entry, onClose }: { entry: E; onClose: () => void }) {
  const { userMap, tz } = useSession();
  const [revs, setRevs] = useState<Awaited<ReturnType<typeof entryRevisions>> | null>(null);
  useEffect(() => { entryRevisions(entry.id).then(setRevs); }, [entry.id]);
  return (
    <Modal open onClose={onClose} title="Entry history" width={680}>
      <div className="flex flex-col gap-4 p-5">
        <div>
          <div className="mb-1 text-xs font-semibold text-muted">Current{entry.edited_at ? ` · edited ${dateTime(entry.edited_at, tz)}` : ""}</div>
          <div className="rounded-md border border-line p-3"><BlockRenderer json={entry.content} /></div>
        </div>
        {revs === null && <div className="text-sm text-faint">Loading…</div>}
        {revs?.map((r) => (
          <div key={r.id}>
            <div className="mb-1 text-xs font-semibold text-muted">
              Before {userMap.get(r.replaced_by)?.name ?? "someone"}'s edit on {dateTime(r.replaced_at, tz)}
              {r.minutes ? ` · ${minutesLabel(r.minutes)}` : ""}
            </div>
            <div className="rounded-md border border-line bg-subtle p-3"><BlockRenderer json={r.content} /></div>
          </div>
        ))}
        <div className="text-xs text-faint">Originally written by {userMap.get(entry.author_id)?.name} on {dateTime(entry.created_at, tz)}.</div>
        {revs?.length === 0 && <div className="text-sm text-faint">This entry has never been edited.</div>}
      </div>
    </Modal>
  );
}
