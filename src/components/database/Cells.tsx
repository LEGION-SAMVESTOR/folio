"use client";
import { useEffect, useState } from "react";
import { Check, ExternalLink, FileIcon, Plus, X } from "lucide-react";
import { Avatar, Popover, SelectList, cx, useAction } from "../ui";
import { useSession } from "../session";
import { addSelectOption, rowPicker, setCell } from "@/app/actions/database";
import { cellValue, formatNumber, OPTION_COLORS, OPTION_COLOR_NAMES, type DbRow, type Property, type SelectOption } from "@/lib/dbtypes";
import { dateTime, dayLabel } from "@/lib/time";
import { uploadFile } from "../editor/EditorMenus";

export function OptionPill({ o }: { o?: SelectOption }) {
  if (!o) return null;
  const c = OPTION_COLORS[o.color] ?? OPTION_COLORS.default;
  return <span className="chip max-w-full truncate" style={{ background: c.bg }}>{o.name}</span>;
}

export function StatusPill({ o }: { o?: SelectOption }) {
  if (!o) return null;
  const c = OPTION_COLORS[o.color] ?? OPTION_COLORS.default;
  return (
    <span className="chip rounded-full pl-1.5" style={{ background: c.bg }}>
      <span className="h-2 w-2 rounded-full" style={{ background: o.group === "complete" ? "#0f9d58" : o.group === "in_progress" ? "#2f80ed" : "#9b9a97" }} />
      {o.name}
    </span>
  );
}

/** Read-only display of a cell. */
export function CellDisplay({ row, prop, props, relationTitles, compact }: { row: DbRow; prop: Property; props: Property[]; relationTitles?: Record<string, string>; compact?: boolean }) {
  const { userMap, tz } = useSession();
  const v = cellValue(row, prop, props, userMap);
  if (v == null || v === "" || (Array.isArray(v) && !v.length)) return null;
  switch (prop.type) {
    case "number": return <span className="block w-full text-right tabular-nums">{formatNumber(v, prop.config.format)}</span>;
    case "select": return <OptionPill o={prop.config.options?.find((o) => o.id === v)} />;
    case "status": return <StatusPill o={prop.config.options?.find((o) => o.id === v)} />;
    case "multi_select": return <span className={cx("flex gap-1", compact ? "flex-nowrap overflow-hidden" : "flex-wrap")}>{(v as string[]).map((id) => <OptionPill key={id} o={prop.config.options?.find((o) => o.id === id)} />)}</span>;
    case "date": return <span>{dayLabel(v.start, tz)}{v.end ? ` → ${dayLabel(v.end, tz)}` : ""}</span>;
    case "person": return <span className="flex flex-wrap gap-2">{(v as string[]).map((id) => <span key={id} className="flex items-center gap-1"><Avatar user={userMap.get(id)} size={18} />{!compact && userMap.get(id)?.name}</span>)}</span>;
    case "created_by": case "edited_by": return <span className="flex items-center gap-1"><Avatar user={userMap.get(v)} size={18} />{userMap.get(v)?.name}</span>;
    case "created_time": case "edited_time": return <span className="text-muted">{dateTime(v, tz)}</span>;
    case "checkbox": return <CheckBox checked={!!v} />;
    case "url": return <a href={/^https?:/.test(v) ? v : `https://${v}`} target="_blank" rel="noreferrer" className="truncate underline decoration-[var(--border-strong)]" onClick={(e) => e.stopPropagation()}>{v}</a>;
    case "email": return <a href={`mailto:${v}`} className="truncate underline decoration-[var(--border-strong)]" onClick={(e) => e.stopPropagation()}>{v}</a>;
    case "phone": return <a href={`tel:${v}`} className="truncate" onClick={(e) => e.stopPropagation()}>{v}</a>;
    case "files": return <span className="flex flex-wrap gap-1">{(v as { url: string; name: string }[]).map((f) => <a key={f.url} href={f.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="chip bg-subtle"><FileIcon size={11} />{f.name}</a>)}</span>;
    case "relation": return <span className="flex flex-wrap gap-1">{(v as string[]).map((id) => <a key={id} href={`/p/${id}`} onClick={(e) => e.stopPropagation()} className="underline decoration-[var(--border-strong)]">↗ {relationTitles?.[id] ?? "Untitled"}</a>)}</span>;
    case "formula": {
      if (v && typeof v === "object" && "error" in v) return <span className="text-xs text-danger" title={v.error}>Error</span>;
      if (typeof v === "boolean") return <CheckBox checked={v} />;
      if (v instanceof Date) return <span>{v.toISOString().slice(0, 10)}</span>;
      if (typeof v === "number") return <span className="block w-full text-right tabular-nums">{formatNumber(v, prop.config.format)}</span>;
      return <span>{Array.isArray(v) ? v.join(", ") : String(v)}</span>;
    }
    default: return <span className={compact ? "truncate" : "whitespace-pre-wrap break-words"}>{String(v)}</span>;
  }
}

export function CheckBox({ checked, onChange }: { checked: boolean; onChange?: (v: boolean) => void }) {
  return (
    <button type="button" disabled={!onChange} onClick={(e) => { e.stopPropagation(); onChange?.(!checked); }}
      className={cx("flex h-4 w-4 items-center justify-center rounded-[3px] border", checked ? "on-fill border-transparent bg-accent text-[var(--accent-fg)]" : "border-control", onChange && "hover:bg-hover")}>
      {checked && <Check size={12} strokeWidth={3} />}
    </button>
  );
}

const READONLY_TYPES = new Set(["formula", "created_time", "created_by", "edited_time", "edited_by", "unique_id"]);

/** Editable cell: shows the display and opens an editor appropriate to the type. */
export function CellEditor({ row, prop, props, canEdit, relationTitles, compact, className }: {
  row: DbRow; prop: Property; props: Property[]; canEdit: boolean; relationTitles?: Record<string, string>; compact?: boolean; className?: string;
}) {
  const { run } = useAction();
  const save = (v: any) => run(() => setCell(row.id, prop.id, v));
  const display = <CellDisplay row={row} prop={prop} props={props} relationTitles={relationTitles} compact={compact} />;
  const editable = canEdit && !READONLY_TYPES.has(prop.type);
  if (!editable) return <div className={cx("flex min-h-[32px] items-center px-2", className)}>{display}</div>;
  const v = row.cells[prop.id];

  if (prop.type === "checkbox") return <div className={cx("flex min-h-[32px] items-center px-2", className)}><CheckBox checked={!!v} onChange={save} /></div>;

  return (
    <Popover block width={prop.type === "text" ? 360 : 280} trigger={({ toggle }) => (
      <div role="button" tabIndex={0} onClick={toggle} onKeyDown={(e) => e.key === "Enter" && toggle()}
        className={cx("flex min-h-[32px] w-full cursor-pointer items-center overflow-hidden px-2 hover:bg-hover", className)}>
        {display ?? <span className="text-faint opacity-0 group-hover/row:opacity-100">Empty</span>}
      </div>
    )}>
      {(close) => <EditorBody prop={prop} value={v} save={save} close={close} rowId={row.id} relationTitles={relationTitles} />}
    </Popover>
  );
}

function EditorBody({ prop, value, save, close, rowId, relationTitles }: { prop: Property; value: any; save: (v: any) => void; close: () => void; rowId: string; relationTitles?: Record<string, string> }) {
  const { users } = useSession();
  const { run } = useAction();
  switch (prop.type) {
    case "text": case "url": case "email": case "phone": case "number":
      return <TextEditor initial={value ?? ""} multiline={prop.type === "text"} type={prop.type === "number" ? "number" : "text"}
        onDone={(s) => { close(); const nv = prop.type === "number" ? (s === "" ? null : Number(s)) : s; if (nv !== (value ?? (prop.type === "number" ? null : ""))) save(nv); }} />;
    case "select": case "status":
      return <OptionEditor prop={prop} selected={value ? [value] : []} onToggle={(id) => { save(id === value ? null : id); close(); }} onCreate={async (name) => {
        const id = await run(() => addSelectOption(prop.id, name, OPTION_COLOR_NAMES[1 + Math.floor(Math.random() * (OPTION_COLOR_NAMES.length - 1))]));
        if (id) { save(id); close(); }
      }} />;
    case "multi_select": {
      const sel: string[] = value ?? [];
      return <OptionEditor prop={prop} selected={sel} onToggle={(id) => save(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id])} onCreate={async (name) => {
        const id = await run(() => addSelectOption(prop.id, name, OPTION_COLOR_NAMES[1 + Math.floor(Math.random() * (OPTION_COLOR_NAMES.length - 1))]));
        if (id) save([...sel, id]);
      }} />;
    }
    case "person": {
      const sel: string[] = value ?? [];
      return <SelectList multi items={users.filter((u) => u.active).map((u) => ({ id: u.id, label: u.name, u }))} value={sel}
        render={(i) => <><Avatar user={(i as any).u} size={18} />{i.label}</>}
        onPick={(id) => save(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id])} />;
    }
    case "date":
      return (
        <div className="flex flex-col gap-2 p-2">
          <label className="text-xs text-muted">Start</label>
          <input type="date" className="input" autoFocus value={value?.start ?? ""} onChange={(e) => save(e.target.value ? { ...value, start: e.target.value } : null)} />
          <label className="text-xs text-muted">End (optional)</label>
          <input type="date" className="input" value={value?.end ?? ""} onChange={(e) => value?.start && save({ start: value.start, end: e.target.value || undefined })} />
          <button className="btn justify-center text-muted" onClick={() => { save(null); close(); }}>Clear</button>
        </div>
      );
    case "files": {
      const list: { url: string; name: string }[] = value ?? [];
      return (
        <div className="flex flex-col gap-1 p-1">
          {list.map((f) => (
            <div key={f.url} className="flex items-center gap-2 px-1 text-sm">
              <FileIcon size={14} /><a href={f.url} target="_blank" rel="noreferrer" className="flex-1 truncate underline">{f.name}</a>
              <button title="Remove" className="icon-btn" onClick={() => save(list.filter((x) => x.url !== f.url))}><X size={13} /></button>
            </div>
          ))}
          <label className="btn cursor-pointer justify-center">
            <Plus size={14} />Upload
            <input type="file" multiple className="hidden" onChange={async (e) => {
              const files = [...(e.target.files ?? [])];
              const added: { url: string; name: string }[] = [];
              for (const f of files) {
                const url = await run(() => uploadFile(f));
                if (url) added.push({ url, name: f.name });
              }
              if (added.length) save([...list, ...added]);
            }} />
          </label>
        </div>
      );
    }
    case "relation":
      return <RelationEditor prop={prop} value={value ?? []} save={save} rowId={rowId} titles={relationTitles ?? {}} />;
    default:
      return null;
  }
}

function TextEditor({ initial, onDone, multiline, type }: { initial: string; onDone: (s: string) => void; multiline?: boolean; type?: string }) {
  const [v, setV] = useState(String(initial));
  const done = () => onDone(v);
  return multiline ? (
    <textarea autoFocus className="input min-h-[80px] w-full" value={v} onChange={(e) => setV(e.target.value)} onBlur={done}
      onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); done(); } if (e.key === "Escape") onDone(String(initial)); }} />
  ) : (
    <input autoFocus type={type} className="input w-full" value={v} onChange={(e) => setV(e.target.value)} onBlur={done}
      onKeyDown={(e) => { if (e.key === "Enter") done(); if (e.key === "Escape") onDone(String(initial)); }} />
  );
}

function OptionEditor({ prop, selected, onToggle, onCreate }: { prop: Property; selected: string[]; onToggle: (id: string) => void; onCreate: (name: string) => void }) {
  const [q, setQ] = useState("");
  const opts = prop.config.options ?? [];
  const list = opts.filter((o) => o.name.toLowerCase().includes(q.toLowerCase()));
  const exact = opts.some((o) => o.name.toLowerCase() === q.trim().toLowerCase());
  return (
    <div className="w-[260px]">
      <input autoFocus className="input mb-1" placeholder={prop.type === "status" ? "Search status…" : "Search or create an option…"} value={q} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { if (list[0] && (exact || prop.type === "status")) onToggle(list[0].id); else if (q.trim()) { onCreate(q.trim()); setQ(""); } } }} />
      {list.map((o) => (
        <button key={o.id} className="menu-item" onClick={() => onToggle(o.id)}>
          <span className="flex-1">{prop.type === "status" ? <StatusPill o={o} /> : <OptionPill o={o} />}</span>
          {selected.includes(o.id) && <Check size={14} className="text-accent" />}
        </button>
      ))}
      {q.trim() && !exact && prop.type !== "status" && (
        <button className="menu-item" onClick={() => { onCreate(q.trim()); setQ(""); }}><Plus size={14} />Create <OptionPill o={{ id: "", name: q.trim(), color: "default" }} /></button>
      )}
      {!opts.length && !q && <div className="px-2 py-1 text-xs text-faint">Type to create the first option</div>}
    </div>
  );
}

function RelationEditor({ prop, value, save, titles }: { prop: Property; value: string[]; save: (v: any) => void; rowId: string; titles: Record<string, string> }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<{ id: string; title: string }[]>([]);
  useEffect(() => {
    if (!prop.config.relationDb) return;
    const t = setTimeout(() => rowPicker(prop.config.relationDb!, q).then(setItems), 150);
    return () => clearTimeout(t);
  }, [q, prop.config.relationDb]);
  if (!prop.config.relationDb) return <div className="p-2 text-sm text-muted">Pick the related database in this property's settings first.</div>;
  return (
    <div className="w-[280px]">
      {value.length > 0 && (
        <div className="mb-1 flex flex-wrap gap-1 border-b border-line p-1">
          {value.map((id) => <span key={id} className="chip bg-subtle">{titles[id] ?? items.find((i) => i.id === id)?.title ?? "Untitled"}<button onClick={() => save(value.filter((x) => x !== id))}><X size={11} /></button></span>)}
        </div>
      )}
      <input autoFocus className="input mb-1" placeholder="Search rows…" value={q} onChange={(e) => setQ(e.target.value)} />
      {items.map((i) => (
        <button key={i.id} className="menu-item" onClick={() => save(value.includes(i.id) ? value.filter((x) => x !== i.id) : [...value, i.id])}>
          <span className="flex-1 truncate">{i.title}</span>{value.includes(i.id) && <Check size={14} className="text-accent" />}
        </button>
      ))}
      <a href={`/p/${prop.config.relationDb}`} className="menu-item text-muted"><ExternalLink size={13} />Open related database</a>
    </div>
  );
}
