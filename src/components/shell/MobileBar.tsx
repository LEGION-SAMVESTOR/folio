"use client";
// Phones: the main places at the bottom of the screen, and a quick way to add an entry to one of your tasks.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CheckSquare, ClipboardCheck, Inbox, Menu, Plus } from "lucide-react";
import { Modal, cx, useAction } from "../ui";
import { useSession } from "../session";
import { addEntry } from "@/app/actions/work";
import type { TaskWithMeta } from "@/lib/types";
import { ClientChip, StatusChip } from "../worklog/chips";
import { ImageAttachments, uploadImage } from "../worklog/EntryImages";

export function MobileBar({ unread }: { unread: number }) {
  const path = usePathname();
  const [adding, setAdding] = useState(false);
  const item = (href: string, label: string, icon: React.ReactNode, on: boolean, badge = 0) => (
    <Link href={href} aria-current={on ? "page" : undefined} className={cx("relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px]", on ? "font-semibold text-accent" : "text-muted")}>
      {icon}{label}
      {badge > 0 && <span className="absolute left-1/2 top-1 ml-1.5 min-w-4 rounded-full bg-[var(--danger)] px-1 text-center text-[10px] font-semibold leading-4 text-[var(--danger-fg)]">{badge > 9 ? "9+" : badge}</span>}
    </Link>
  );
  return (
    <>
      <nav className="mobile-bar no-print flex shrink-0 border-t border-line bg-sidebar md:hidden" aria-label="Main">
        {item("/tasks", "My tasks", <CheckSquare size={20} />, path === "/tasks")}
        {item("/checkins", "Check-ins", <ClipboardCheck size={20} />, path.startsWith("/checkins"))}
        <button className="flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium" onClick={() => setAdding(true)}>
          <span className="flex h-7 w-11 items-center justify-center rounded-full on-fill bg-accent text-[var(--accent-fg)]"><Plus size={20} /></span>Add entry
        </button>
        {item("/inbox", "Inbox", <Inbox size={20} />, path.startsWith("/inbox"), unread)}
        <button className="flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] text-muted" onClick={() => window.dispatchEvent(new Event("folio-menu"))}><Menu size={20} />Menu</button>
      </nav>
      {adding && <QuickEntry onClose={() => setAdding(false)} taskId={path.match(/^\/tasks\/([a-z0-9]+)$/i)?.[1]} />}
    </>
  );
}

function QuickEntry({ onClose, taskId }: { onClose: () => void; taskId?: string }) {
  const { status } = useSession();
  const { run, pending } = useAction();
  const [tasks, setTasks] = useState<TaskWithMeta[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [task, setTask] = useState<TaskWithMeta | null>(null);
  const [q, setQ] = useState("");
  const [text, setText] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(0);
  useEffect(() => {
    fetch("/api/review?all=1").then((r) => r.json()).then((d: { tasks: TaskWithMeta[] }) => {
      setTasks(d.tasks);
      const here = d.tasks.find((t) => t.id === taskId);
      if (here) setTask(here);
    }).catch(() => setFailed(true));
  }, [taskId]);
  const list = (tasks ?? []).filter((t) => status(t.status).kind === "open" && `${t.title} ${t.client_name} ${t.client_code ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));

  async function addFiles(files: File[]) {
    setUploading((n) => n + files.length);
    for (const f of files) {
      const name = await run(() => uploadImage(f));
      setUploading((n) => n - 1);
      if (typeof name === "string") setImages((l) => [...l, name]);
    }
  }
  async function save() {
    if (!task) return;
    const content = JSON.stringify(text.trim().split("\n").map((line) => ({ type: "paragraph", content: line })));
    if (await run(() => addEntry(task.id, { content, text: text.trim(), images }), "Entry added")) onClose();
  }

  return (
    <Modal open onClose={onClose} width={520} title={task ? "Add entry" : "Which task?"}>
      {!task ? (
        <div className="flex flex-col gap-2 p-4">
          <input className="input h-11" placeholder="Find one of your tasks…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="max-h-[50vh] overflow-y-auto">
            {list.map((t) => (
              <button key={t.id} className="flex w-full flex-col items-start gap-1 rounded-[var(--radius)] px-2 py-2.5 text-left hover:bg-hover" onClick={() => setTask(t)}>
                <span className="font-medium leading-snug">{t.title}</span>
                <span className="flex gap-1.5"><ClientChip short name={t.client_name} color={t.client_color} code={t.client_code} kind={t.client_kind} /><StatusChip status={t.status} /></span>
              </button>
            ))}
            {failed && <p className="p-4 text-sm text-muted">Couldn't load your tasks. Check the connection and try again.</p>}
            {!failed && !tasks && <p className="p-4 text-sm text-muted">Loading your tasks…</p>}
            {tasks && !list.length && <p className="p-4 text-sm text-muted">{q ? "No task matches that." : "You have no open tasks."}</p>}
          </div>
        </div>
      ) : (
        <form className="flex flex-col gap-3 p-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate font-medium">{task.title}</span><button type="button" className="btn text-muted" onClick={() => setTask(null)}>Change</button></div>
          <textarea autoFocus className="input min-h-[120px]" placeholder="What did you do?" value={text} onChange={(e) => setText(e.target.value)} />
          <ImageAttachments images={images} uploading={uploading} onRemove={(n) => setImages((l) => l.filter((x) => x !== n))} onPick={addFiles} />
          <button className="btn btn-primary h-11 justify-center" disabled={pending || uploading > 0 || (!text.trim() && !images.length)}>Add entry</button>
        </form>
      )}
    </Modal>
  );
}
