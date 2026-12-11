"use client";
// The check-ins laid out like the old Google Sheet: same columns, cells you edit in place.
// Click selects, double-click / Enter / typing edits, arrows and Tab move, Ctrl+C / Ctrl+V copy and paste.
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Plus } from "lucide-react";
import { Avatar, Popover, SelectList, cx, useAction, useToast } from "../ui";
import { useSession } from "../session";
import { createTask, findParkedTask, setAssignees, updateTask } from "@/app/actions/work";
import type { TaskWithMeta } from "@/lib/types";
import { dmy } from "@/lib/workcfg";
import { tint } from "./chips";
import { useStatusChange } from "./StatusChange";
import { TaskLink, useTaskPanel } from "./TaskPanel";
import { canEditTask } from "./TaskViews";

const COLS = [
  { id: "client", label: "Client", w: 84 },
  { id: "title", label: "Task", w: 270 },
  { id: "status", label: "Status", w: 150 },
  { id: "pending", label: "Pending", w: 200 },
  { id: "done", label: "Done Date", w: 92 },
  { id: "people", label: "Assigned to", w: 136 },
  { id: "start", label: "Start Date", w: 100 },
] as const;
type ColId = (typeof COLS)[number]["id"];
type Pos = { id: string; c: number };

export function SheetView({ rows, team, showDone, onShowDone }: { rows: TaskWithMeta[]; team: string; showDone: boolean; onShowDone: (v: boolean) => void }) {
  const { me, users, userMap, orderedClients, status, statuses, statusesForTeam } = useSession();
  const { run } = useAction();
  const toast = useToast();
  const panel = useTaskPanel();
  const changeStatus = useStatusChange();
  const [q, setQ] = useState("");
  const [client, setClient] = useState("");
  const [st, setSt] = useState("");
  const [person, setPerson] = useState("");
  const [sort, setSort] = useState<{ c: ColId; dir: 1 | -1 } | null>(null);
  const [sel, setSel] = useState<Pos | null>(null);
  const [edit, setEdit] = useState<{ pos: Pos; start?: string } | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({}); // text shown while it saves
  const box = useRef<HTMLDivElement>(null);

  const names = (t: TaskWithMeta) => t.assignees.map((a) => userMap.get(a)?.name ?? "?").join(", ");
  const clientName = (t: TaskWithMeta) => t.client_code || t.client_name;
  const text = (t: TaskWithMeta, c: ColId): string => {
    const d = draft[`${t.id}:${c}`];
    if (d !== undefined) return d;
    switch (c) {
      case "client": return clientName(t);
      case "title": return t.title;
      case "status": return status(t.status).label;
      case "pending": return t.pending;
      case "done": return t.done_date ? dmy(t.done_date) : "";
      case "people": return names(t);
      case "start": return t.start_date ? dmy(t.start_date) : "";
    }
  };
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const l = rows.filter((t) => (!client || t.client_id === client) && (!st || t.status === st) && (!person || t.assignees.includes(person))
      && (!needle || `${t.title} ${t.pending} ${t.client_name} ${t.client_code ?? ""}`.toLowerCase().includes(needle)));
    if (sort) {
      const val = (t: TaskWithMeta) => sort.c === "status" ? String(statuses.findIndex((s) => s.id === t.status)).padStart(3, "0") : sort.c === "start" ? t.start_date ?? "" : sort.c === "done" ? t.done_date ?? "" : text(t, sort.c).toLowerCase();
      l.sort((a, b) => val(a).localeCompare(val(b)) * sort.dir);
    }
    return l;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, client, st, person, sort, statuses]);

  const can = (t: TaskWithMeta, c: ColId) => {
    if (c === "done") return false;
    if (c === "client" || c === "people") return !!me.is_admin || t.created_by === me.id;
    return canEditTask(t, me);
  };
  const why = (t: TaskWithMeta, c: ColId) => c === "done" ? "Done Date fills itself in when the status becomes Done, Preview Sent or Message Sent"
    : can(t, c) ? "" : c === "client" || c === "people" ? "Only the task's creator or an admin can change this" : "View only: you didn't create this task and it isn't assigned to you";

  const focusBox = () => requestAnimationFrame(() => box.current?.focus({ preventScroll: true }));
  const select = (p: Pos) => {
    setSel(p); setEdit(null); focusBox();
    requestAnimationFrame(() => box.current?.querySelector(`[data-cell="${p.id}:${p.c}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" }));
  };
  const begin = (p: Pos, start?: string) => {
    const t = list.find((x) => x.id === p.id);
    if (!t) return;
    setSel(p);
    const c = COLS[p.c].id;
    if (!can(t, c)) { toast(why(t, c)); focusBox(); return; }
    setEdit({ pos: p, start });
  };
  const move = (p: Pos, dr: number, dc: number) => {
    const r = list.findIndex((t) => t.id === p.id);
    let nr = r + dr, nc = p.c + dc;
    if (nc >= COLS.length) { nc = 0; nr++; }
    if (nc < 0) { nc = COLS.length - 1; nr--; }
    if (nr < 0 || nr >= list.length) { select(p); return; }
    select({ id: list[nr].id, c: nc });
  };

  async function save(t: TaskWithMeta, c: ColId, v: string) {
    if (!can(t, c)) return;
    const value = v.trim();
    const key = `${t.id}:${c}`;
    const commit = async (shown: string, fn: () => Promise<unknown>) => {
      setDraft((d) => ({ ...d, [key]: shown }));
      await run(fn);
      setDraft((d) => { const n = { ...d }; delete n[key]; return n; });
    };
    if (c === "title" && value && value !== t.title) await commit(value, () => updateTask(t.id, { title: value }));
    if (c === "pending" && value !== t.pending) await commit(value, () => updateTask(t.id, { pending: value }));
    if (c === "start" && value !== (t.start_date ?? "")) await commit(value ? dmy(value) : "", () => updateTask(t.id, { start_date: value || null }));
    if (c === "client" && value && value !== t.client_id) await run(() => updateTask(t.id, { client_id: value }));
    if (c === "status" && value !== t.status) await changeStatus(t, value);
  }

  function onKey(e: React.KeyboardEvent) {
    if (edit || !sel || e.target !== box.current) return;
    const t = list.find((x) => x.id === sel.id);
    if (!t) return;
    const c = COLS[sel.c].id;
    const arrows: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (arrows[e.key]) { e.preventDefault(); const [dr, dc] = arrows[e.key]; if (dc && (sel.c + dc < 0 || sel.c + dc >= COLS.length)) return; move(sel, dr, dc); return; }
    if (e.key === "Tab") {
      const r = list.findIndex((x) => x.id === sel.id);
      const atEnd = e.shiftKey ? r === 0 && sel.c === 0 : r === list.length - 1 && sel.c === COLS.length - 1;
      if (atEnd) { setSel(null); return; } // let Tab leave the sheet
      e.preventDefault(); move(sel, 0, e.shiftKey ? -1 : 1); return;
    }
    if (e.key === "Enter" || e.key === "F2") { e.preventDefault(); begin(sel); return; }
    if (e.key === "Escape") { setSel(null); return; }
    if ((e.key === "Delete" || e.key === "Backspace") && (c === "pending" || c === "start")) { e.preventDefault(); if (can(t, c)) save(t, c, ""); return; }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && (c === "title" || c === "pending")) { e.preventDefault(); begin(sel, e.key); }
  }
  function onCopy(e: React.ClipboardEvent) {
    const t = sel && list.find((x) => x.id === sel.id);
    if (edit || !t || e.target !== box.current) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", text(t, COLS[sel.c].id));
  }
  function onPaste(e: React.ClipboardEvent) {
    const t = sel && list.find((x) => x.id === sel.id);
    if (edit || !t || e.target !== box.current) return;
    const c = COLS[sel.c].id;
    const v = e.clipboardData.getData("text/plain").replace(/\s+/g, " ").trim();
    e.preventDefault();
    if (!v) return;
    if (!can(t, c)) return toast(why(t, c));
    if (c === "title" || c === "pending") save(t, c, v);
    else if (c === "status") {
      const s = statusesForTeam(t.team).find((x) => x.label.toLowerCase() === v.toLowerCase());
      if (s) save(t, c, s.id); else toast(`“${v}” isn't a status`, "error");
    } else toast("Pick this one from its list instead");
  }

  const width = 40 + COLS.reduce((n, c) => n + c.w, 0);
  const used = [...new Set(rows.map((t) => t.status))].sort((a, b) => statuses.findIndex((s) => s.id === a) - statuses.findIndex((s) => s.id === b));
  const usedClients = orderedClients.filter((c) => rows.some((t) => t.client_id === c.id));
  const usedPeople = users.filter((u) => rows.some((t) => t.assignees.includes(u.id)));
  const filtered = !!(q || client || st || person);

  return (
    <div className="sheet">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <input className="input h-9 w-full sm:w-48" placeholder="Find in sheet…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input h-9 w-auto max-sm:flex-1" aria-label="Client" value={client} onChange={(e) => setClient(e.target.value)}><option value="">All clients</option>{usedClients.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ${c.name}` : c.name}</option>)}</select>
        <select className="input h-9 w-auto max-sm:flex-1" aria-label="Status" value={st} onChange={(e) => setSt(e.target.value)}><option value="">All statuses</option>{used.map((s) => <option key={s} value={s}>{status(s).label}</option>)}</select>
        <select className="input h-9 w-auto max-sm:flex-1" aria-label="Person" value={person} onChange={(e) => setPerson(e.target.value)}><option value="">Everyone</option>{usedPeople.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
        {filtered && <button className="btn h-9 text-muted" onClick={() => { setQ(""); setClient(""); setSt(""); setPerson(""); }}>Clear</button>}
        <label className="ml-auto flex items-center gap-2 text-[13px] text-muted"><input type="checkbox" checked={showDone} onChange={(e) => onShowDone(e.target.checked)} />Show older done tasks</label>
        <span className="text-[13px] tabular-nums text-faint">{list.length} {list.length === 1 ? "row" : "rows"}</span>
      </div>

      <div ref={box} tabIndex={0} onKeyDown={onKey} onCopy={onCopy} onPaste={onPaste} aria-label="Check-ins sheet" className="sheet-box overflow-auto border border-line-strong bg-card outline-none">
        <table style={{ width, minWidth: "100%" }}>
          <colgroup><col style={{ width: 40 }} />{COLS.map((c) => <col key={c.id} style={{ width: c.w }} />)}</colgroup>
          <thead>
            <tr className="sheet-letters"><th />{COLS.map((c, i) => <th key={c.id} className={cx(sel?.c === i && "on")}>{String.fromCharCode(65 + i)}</th>)}</tr>
            <tr className="sheet-heads"><th />{COLS.map((c) => (
              <th key={c.id} aria-sort={sort?.c === c.id ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
                <button title="Sort by this column" onClick={() => setSort(sort?.c !== c.id ? { c: c.id, dir: 1 } : sort.dir === 1 ? { c: c.id, dir: -1 } : null)}>{c.label}{sort?.c === c.id && (sort.dir === 1 ? " ↑" : " ↓")}</button>
              </th>
            ))}</tr>
          </thead>
          <tbody>
            {list.map((t, r) => (
              <tr key={t.id} className={cx(panel?.current === t.id && "open")}>
                <th className={cx("sheet-num", sel?.id === t.id && "on")}>{r + 1}</th>
                {COLS.map((col, c) => {
                  const on = sel?.id === t.id && sel.c === c;
                  const ed = edit?.pos.id === t.id && edit.pos.c === c ? edit : null;
                  const pos = { id: t.id, c };
                  const color = status(t.status).color;
                  return (
                    <td key={col.id} data-cell={`${t.id}:${c}`} title={ed ? undefined : why(t, col.id) || undefined}
                      className={cx(on && "sel", ed && "editing", !can(t, col.id) && "locked")}
                      style={col.id === "status" ? { background: tint(color, 0.2) } : undefined}
                      onMouseDown={(e) => { if (ed || (e.target as HTMLElement).closest("a,button")) return; e.preventDefault(); select(pos); }}
                      onClick={(e) => { if (!ed && (col.id === "status" || col.id === "people") && can(t, col.id) && !(e.target as HTMLElement).closest("a")) begin(pos); }}
                      onDoubleClick={() => { if (!ed) begin(pos); }}>
                      {ed ? (
                        <CellEditor t={t} col={col.id} start={ed.start}
                          onSave={(v, next) => { setEdit(null); save(t, col.id, v); if (next === "down") move(pos, 1, 0); else if (next === "right") move(pos, 0, 1); else if (next === "left") move(pos, 0, -1); }}
                          onCancel={() => select(pos)} />
                      ) : col.id === "people" ? (
                        <span className="sheet-text flex items-center gap-1.5">{t.assignees.slice(0, 3).map((a) => <Avatar key={a} user={userMap.get(a)} size={16} />)}<span className="truncate">{names(t)}</span></span>
                      ) : (
                        <span className={cx("sheet-text", col.id === "title" && "pr-6")}>{text(t, col.id)}</span>
                      )}
                      {!ed && col.id === "title" && <TaskLink id={t.id} className="sheet-open" title="Open task" aria-label={`Open ${t.title}`}><ExternalLink size={13} /></TaskLink>}
                    </td>
                  );
                })}
              </tr>
            ))}
            {!list.length && <tr><th className="sheet-num" /><td colSpan={COLS.length} className="!py-6 text-center text-muted">{filtered ? "No rows match those filters." : "No tasks yet."}</td></tr>}
            <NewRow team={team} n={list.length + 1} defaultClient={client} />
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CellEditor({ t, col, start, onSave, onCancel }: {
  t: TaskWithMeta; col: ColId; start?: string; onSave: (v: string, next?: "down" | "right" | "left") => void; onCancel: () => void;
}) {
  const { orderedClients, statusesForTeam, users } = useSession();
  const { run } = useAction();
  const ref = useRef<any>(null);
  const finished = useRef(false);
  const initial = col === "title" ? t.title : col === "pending" ? t.pending : col === "start" ? t.start_date ?? "" : col === "status" ? t.status : t.client_id;
  const [v, setV] = useState(start ?? initial);
  useEffect(() => {
    const el: HTMLInputElement | HTMLSelectElement | null = ref.current;
    if (!el) return;
    el.focus();
    if (start === undefined && el.tagName === "INPUT") (el as HTMLInputElement).select();
    if (el instanceof HTMLSelectElement) try { el.showPicker(); } catch { /* needs a click in some browsers */ }
  }, [start]);
  const done = (value: string, next?: "down" | "right" | "left") => { if (finished.current) return; finished.current = true; onSave(value, next); };
  const cancel = () => { if (finished.current) return; finished.current = true; onCancel(); };
  const keys = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") { e.preventDefault(); cancel(); }
    if (e.key === "Enter" && e.currentTarget.tagName !== "SELECT") { e.preventDefault(); done(v, "down"); }
    if (e.key === "Tab") { e.preventDefault(); done(v, e.shiftKey ? "left" : "right"); }
  };

  if (col === "people") return (
    <Popover open block onOpenChange={(o) => { if (!o) cancel(); }} trigger={() => <span className="sheet-text truncate">{t.assignees.map((a) => users.find((u) => u.id === a)?.name).join(", ") || " "}</span>}>
      <SelectList multi items={users.filter((u) => u.active || t.assignees.includes(u.id)).map((u) => ({ id: u.id, label: u.name, u }))} value={t.assignees}
        render={(i) => <><Avatar user={(i as any).u} size={18} />{i.label}</>}
        onPick={(id) => run(() => setAssignees(t.id, t.assignees.includes(id) ? t.assignees.filter((x) => x !== id) : [...t.assignees, id]))} />
    </Popover>
  );
  if (col === "status" || col === "client") return (
    <select ref={ref} className="sheet-edit" aria-label={col} value={v} onKeyDown={keys} onBlur={cancel} onChange={(e) => done(e.target.value)}>
      {col === "status" ? statusesForTeam(t.team).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)
        : orderedClients.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ${c.name}` : c.name}</option>)}
    </select>
  );
  return <input ref={ref} type={col === "start" ? "date" : "text"} className="sheet-edit" aria-label={col} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={keys} onBlur={() => done(v)} />;
}

/** The empty row at the bottom: type a task and press Enter. */
function NewRow({ team, n, defaultClient }: { team: string; n: number; defaultClient: string }) {
  const { me, orderedClients } = useSession();
  const { run, pending } = useAction();
  const toast = useToast();
  const panel = useTaskPanel();
  const [client, setClient] = useState("");
  const [title, setTitle] = useState("");
  useEffect(() => { try { setClient(defaultClient || localStorage.getItem("folio-last-client") || ""); } catch {} }, [defaultClient]);
  const options = orderedClients.filter((c) => c.status !== "past");
  const picked = options.some((c) => c.id === client) ? client : "";
  async function add() {
    if (!title.trim() || pending) return;
    if (!picked) return toast("Pick a client first", "error");
    const parked = await run(() => findParkedTask(picked, title));
    if (parked && typeof parked === "object") {
      toast(`That task already exists (${parked.status}). Opened it instead.`);
      setTitle("");
      panel?.open(parked.id);
      return;
    }
    if (await run(() => createTask({ clientId: picked, title: title.trim(), team, assignees: [me.id] }), "Task added")) {
      setTitle("");
      try { localStorage.setItem("folio-last-client", picked); } catch {}
    }
  }
  return (
    <tr className="sheet-new">
      <th className="sheet-num">{n}</th>
      <td><select className="sheet-edit" aria-label="Client for the new task" value={picked} onChange={(e) => setClient(e.target.value)}><option value="">Client…</option>{options.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ${c.name}` : c.name}</option>)}</select></td>
      <td><input className="sheet-edit" aria-label="New task" placeholder="Type a new task and press Enter" value={title} disabled={pending} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") add(); }} /></td>
      <td colSpan={COLS.length - 2}><button className="btn h-7 text-muted" disabled={!title.trim() || pending} onClick={add}><Plus size={14} />Add row</button></td>
    </tr>
  );
}
