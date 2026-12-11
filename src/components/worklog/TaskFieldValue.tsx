"use client";
import { useEffect, useState } from "react";
import { AlignLeft, CalendarDays, CheckSquare, ChevronDown, ExternalLink, Hash, Link2, UserRound } from "lucide-react";
import { Avatar, cx, Popover, SelectList, useAction } from "../ui";
import { useSession } from "../session";
import { setTaskField } from "@/app/actions/custom";
import { linkText, type FieldType, type TaskField } from "@/lib/taskfields";
import { dayLabel, shortDate } from "@/lib/time";

const ICONS: Record<FieldType, typeof Hash> = { text: AlignLeft, url: Link2, number: Hash, date: CalendarDays, select: ChevronDown, checkbox: CheckSquare, person: UserRound };
export function FieldIcon({ type, size = 15 }: { type: FieldType; size?: number }) {
  const I = ICONS[type] ?? AlignLeft;
  return <I size={size} />;
}

const bare = "input -ml-2 h-7 border-transparent bg-transparent hover:bg-hover focus:bg-[var(--bg)]";

/** One of the team's own fields on a task: shows its value, and edits it in place. */
export function TaskFieldValue({ field, taskId, value, editable }: { field: TaskField; taskId: string; value: string | undefined; editable: boolean }) {
  const { users, userMap, tz } = useSession();
  const { run } = useAction();
  const [text, setText] = useState(value ?? "");
  const [editing, setEditing] = useState(false);
  useEffect(() => setText(value ?? ""), [value]);
  const save = (v: string | null) => run(() => setTaskField(taskId, field.id, v));
  const none = <span className="text-faint">Empty</span>;

  if (field.type === "checkbox") return <input type="checkbox" aria-label={field.name} checked={value === "1"} disabled={!editable} onChange={(e) => save(e.target.checked ? "1" : null)} />;
  if (field.type === "url" && value && !editing) return (
    <span className="group/link flex min-w-0 items-center gap-1">
      <a href={value} target="_blank" rel="noreferrer noopener" title={value} className="flex min-w-0 items-center gap-1.5 text-accent hover:underline"><span className="truncate">{linkText(value)}</span><ExternalLink size={12} className="shrink-0" /></a>
      {editable && <button className="btn h-6 px-1.5 text-xs text-muted" onClick={() => setEditing(true)}>Change</button>}
    </span>
  );
  if (!editable) {
    if (!value) return none;
    if (field.type === "date") return <span>{dayLabel(value, tz)}</span>;
    if (field.type === "person") return <span className="flex items-center gap-1.5"><Avatar user={userMap.get(value)} size={18} />{userMap.get(value)?.name}</span>;
    return <span className="min-w-0 break-words">{value}</span>;
  }
  if (field.type === "date") return <input type="date" aria-label={field.name} className={cx(bare, "w-auto")} value={value ?? ""} onChange={(e) => save(e.target.value || null)} />;
  if (field.type === "select") return (
    <select aria-label={field.name} className={cx(bare, "w-auto max-w-full")} value={value ?? ""} onChange={(e) => save(e.target.value || null)}>
      <option value="">Empty</option>
      {field.options.map((o) => <option key={o}>{o}</option>)}
      {value && !field.options.includes(value) && <option value={value} disabled>{value} (no longer a choice)</option>}
    </select>
  );
  if (field.type === "person") return (
    <Popover width={260} trigger={({ toggle }) => <button className="btn -ml-2" onClick={toggle}>{value ? <><Avatar user={userMap.get(value)} size={18} />{userMap.get(value)?.name ?? "Someone"}</> : none}</button>}>
      {(close) => <SelectList items={users.filter((u) => u.active || u.id === value).map((u) => ({ id: u.id, label: u.name, u }))} value={value ?? null}
        render={(i) => <><Avatar user={i.u} size={18} />{i.label}</>} onPick={(id) => { close(); save(id === value ? null : id); }} />}
    </Popover>
  );
  return (
    <input aria-label={field.name} className={cx(bare, "w-full")} autoFocus={editing} inputMode={field.type === "number" ? "decimal" : field.type === "url" ? "url" : "text"} value={text}
      placeholder={field.type === "url" ? "Paste a link" : "Empty"} onChange={(e) => setText(e.target.value)}
      onBlur={async () => { setEditing(false); if (text.trim() !== (value ?? "") && (await save(text.trim() || null)) === undefined) setText(value ?? ""); }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setText(value ?? ""); setEditing(false); } }} />
  );
}

/** Fields marked "show in lists", on a task row. */
export function RowFields({ fields, values }: { fields: TaskField[]; values: Record<string, string> }) {
  const { userMap } = useSession();
  const shown = fields.filter((f) => f.in_list && values[f.id]);
  if (!shown.length) return null;
  return (
    <span className="flex min-w-0 shrink items-center gap-2 text-xs text-muted @max-3xl:hidden">
      {shown.slice(0, 3).map((f) => {
        const v = values[f.id];
        if (f.type === "url") return <a key={f.id} href={v} target="_blank" rel="noreferrer noopener" title={`${f.name}: ${v}`} className="chip border border-line text-fg hover:bg-active"><ExternalLink size={11} />{f.name}</a>;
        return <span key={f.id} title={`${f.name}: ${v}`} className="chip max-w-[140px] bg-subtle text-fg"><span className="truncate">{f.type === "checkbox" ? f.name : f.type === "date" ? `${f.name} ${shortDate(v)}` : f.type === "person" ? userMap.get(v)?.name : v}</span></span>;
      })}
    </span>
  );
}
