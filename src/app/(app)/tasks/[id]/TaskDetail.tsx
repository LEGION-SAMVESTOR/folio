"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  Briefcase, Calendar, CalendarCheck, CalendarPlus, CircleDot, Clock3, ImageIcon, Layers, Lock, NotebookPen, Copy, Eye, Flag, History, Link2, MoreHorizontal, Repeat, Star, Tag, Trash2, UserRound, Users, Printer,
} from "lucide-react";
import { Avatar, AvatarStack, cx, MenuItem, Popover, SelectList, useAction } from "@/components/ui";
import { useSession } from "@/components/session";
import { AgeChip, ClientChip, PriorityChip, StatusChip, TeamChip } from "@/components/worklog/chips";
import { WorkLog } from "@/components/worklog/WorkLog";
import { HistoryDialog } from "@/components/history/HistoryDialog";
import { FieldIcon, TaskFieldValue } from "@/components/worklog/TaskFieldValue";
import { Comments } from "@/components/worklog/Comments";
import { describeActivity } from "@/components/worklog/activity";
import { PresenceBar, type Presence } from "@/components/editor/CollabEditor";
import { pushRecent } from "@/components/shell/QuickFind";
import { deleteTask, duplicateTask, setAssignees, updateTask } from "@/app/actions/work";
import { useStatusChange } from "@/components/worklog/StatusChange";
import { toggleFavorite } from "@/app/actions/social";
import type { FolioPartialBlock } from "@/components/editor/schema";
import type { TaskAccess } from "@/lib/access";
import { PRIORITIES, type Entry, type TaskWithMeta } from "@/lib/types";
import type { ActivityRow } from "@/lib/server/queries";
import type { CommentRow } from "@/app/actions/social";
import { dateTime, dayKey, dayLabel, minutesLabel, relative, todayKey } from "@/lib/time";

const CollabEditor = dynamic(() => import("@/components/editor/CollabEditor").then((m) => m.CollabEditor), {
  ssr: false, loading: () => <div className="h-10" />,
});

export function TaskDetail({ task, access, entries, comments, activity, favorite, views, panel }: {
  task: TaskWithMeta; access: TaskAccess; entries: (Entry & { revisions: number })[]; comments: CommentRow[];
  activity: ActivityRow[]; favorite: boolean; views: { count: number; recent: { user_id: string; at: number }[] };
  /** Set when shown in the side panel beside a list. */
  panel?: { close: () => void; open: (id: string) => void };
}) {
  const { me, userMap, users, orderedClients, tz, status, statusesForTeam, timeTracking, teamList, fields } = useSession();
  const changeStatus = useStatusChange();
  const personal = task.kind === "personal";
  const router = useRouter();
  const { run } = useAction();
  const [presence, setPresence] = useState<Presence>([]);
  const onPresence = useCallback((p: Presence) => setPresence(p), []);
  const [title, setTitle] = useState(task.title);
  useEffect(() => setTitle(task.title), [task.title]);
  useEffect(() => { pushRecent({ href: `/tasks/${task.id}`, title: task.title, kind: "task" }); }, [task.id, task.title]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [restore, setRestore] = useState<FolioPartialBlock[] | null>(null);
  const creator = userMap.get(task.created_by);
  const tags: string[] = JSON.parse(task.tags || "[]");
  const overdue = task.due_date && task.due_date < todayKey(tz) && status(task.status).kind === "open";
  const roleText = { creator: "You created this task", assignee: "You're assigned", admin: "Admin access", viewer: "View only" }[access.role];

  return (
    <div className={panel ? "w-full px-10 pb-24 pt-4" : "page-shell"}>
      {/* top bar */}
      <div className="no-print mb-5 flex flex-wrap items-center gap-2 text-sm text-muted max-md:mb-4">
        {personal ? <><Link href="/todos" className="flex items-center gap-1 hover:text-fg"><Lock size={13} />Personal to-dos</Link>/</> : <>
          <Link href="/clients" className="hover:text-fg">Clients</Link>/
          <Link href={`/clients/${task.client_id}`} className="hover:text-fg">{task.client_name}</Link>/
        </>}
        <span className="tabular-nums">#{task.number}</span>
        {teamList.length > 1 && <TeamChip team={task.team} />}
        <span className="ml-auto flex items-center gap-2">
          <PresenceBar presence={presence} selfId={me.id} />
          <span className={cx("chip", access.edit ? "bg-subtle text-muted" : "bg-[color-mix(in_srgb,var(--warning)_18%,transparent)] text-fg")}
            title={access.edit ? "You can edit this task" : "Only the creator and assignees can edit. You can still comment."}>
            {!access.edit && <Eye size={12} />}{roleText}
          </span>
          <button className="icon-btn" title="History" onClick={() => setHistoryOpen(true)}><History size={16} /></button>
          <button className="icon-btn" title="Favorite" onClick={() => run(() => toggleFavorite("task", task.id))}>
            <Star size={16} className={favorite ? "fill-[var(--warning)] text-[var(--warning)]" : ""} />
          </button>
          <Popover align="end" trigger={({ toggle }) => <button title="More options" className="icon-btn" onClick={toggle}><MoreHorizontal size={16} /></button>}>
            {(close) => (
              <>
                <MenuItem icon={<Link2 size={14} />} onClick={() => { close(); navigator.clipboard?.writeText(`${location.origin}/tasks/${task.id}`); }}>Copy link</MenuItem>
                <MenuItem icon={<Copy size={14} />} onClick={async () => { close(); const id = await run(() => duplicateTask(task.id)); if (id) { if (panel) panel.open(id); else router.push(`/tasks/${id}`); } }}>Duplicate</MenuItem>
                {!panel && <MenuItem icon={<Printer size={14} />} onClick={() => { close(); setTimeout(() => print(), 50); }}>Print / save as PDF</MenuItem>}
                {access.manage && <>
                  <div className="my-1 border-t border-line" />
                  <MenuItem icon={<Trash2 size={14} />} danger onClick={async () => {
                    close();
                    await run(() => deleteTask(task.id));
                    if (panel) panel.close(); else router.push(personal ? "/todos" : "/tasks");
                  }}>Move to trash</MenuItem>
                </>}
              </>
            )}
          </Popover>
        </span>
      </div>

      <div className={cx("grid grid-cols-1 gap-10", !panel && "lg:grid-cols-[minmax(0,1fr)_320px]")}>
        <div className="min-w-0">
          {access.edit ? (
            <textarea
              value={title} rows={1}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => title.trim() && title !== task.title && run(() => updateTask(task.id, { title }))}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }}
              className="page-title w-full resize-none overflow-hidden bg-transparent font-display text-[28px] font-semibold leading-tight outline-none [field-sizing:content]"
            />
          ) : <h1 className="page-title text-[28px] font-semibold leading-tight">{task.title}</h1>}

          {/* properties */}
          <div className="@container mt-4"><div className="panel grid grid-cols-1 gap-x-8 rounded-[var(--radius-lg)] border border-line bg-card px-4 py-2 @2xl:grid-cols-2">
            {personal ? (
              <Prop icon={<Lock size={15} />} label="Visibility"><span className="text-muted">Personal to-do · only you can see it</span></Prop>
            ) : <>
            <Prop icon={<Briefcase size={15} />} label={task.client_kind === "internal" ? "Workspace" : "Client"}>
              <Popover disabled={!access.manage} width={260} trigger={({ toggle }) => (
                <button className={cx("btn -ml-2", !access.manage && "cursor-default hover:bg-transparent")} onClick={toggle}><ClientChip name={task.client_name} color={task.client_color} /></button>
              )}>
                {(close) => <SelectList items={orderedClients.map((c) => ({ id: c.id, label: `${c.code ?? ""} ${c.name}`, c }))} value={task.client_id}
                  render={(i) => <ClientChip name={(i as any).c.name} color={(i as any).c.color} code={(i as any).c.code} kind={(i as any).c.kind} />}
                  onPick={(id) => { close(); run(() => updateTask(task.id, { client_id: id })); }} />}
              </Popover>
            </Prop>
            {teamList.length > 1 && <Prop icon={<Layers size={15} />} label="Team">
              <Popover disabled={!access.edit} trigger={({ toggle }) => (
                <button className={cx("btn -ml-2", !access.edit && "cursor-default hover:bg-transparent")} onClick={toggle}>{task.team ? <TeamChip team={task.team} /> : <span className="text-faint">No team</span>}</button>
              )}>
                {(close) => [...teamList.map((t) => ({ id: t.id as string, label: `${t.code} · ${t.name}` })), { id: "", label: "No team" }].map((t) => (
                  <button key={t.id || "none"} className="menu-item" onClick={() => { close(); run(() => updateTask(task.id, { team: t.id || null })); }}>{t.label}</button>
                ))}
              </Popover>
            </Prop>}
            </>}
            <Prop icon={<CircleDot size={15} />} label="Status">
              <Popover disabled={!access.edit} trigger={({ toggle }) => (
                <button className={cx("btn -ml-2", !access.edit && "cursor-default hover:bg-transparent")} onClick={toggle}><StatusChip status={task.status} /></button>
              )}>
                {(close) => statusesForTeam(task.team).map((s) => (
                  <button key={s.id} className="menu-item" onClick={() => { close(); changeStatus(task, s.id); }}><StatusChip status={s.id} /></button>
                ))}
              </Popover>
              <AgeChip task={task} className="ml-2" />
            </Prop>
            <Prop icon={<NotebookPen size={15} />} label="Pending">
              <InlineText value={task.pending} editable={access.edit} placeholder="What's pending — shows in check-ins"
                onSave={(v) => run(() => updateTask(task.id, { pending: v }))} />
            </Prop>
            {(task.team === "GD" || task.images != null) && (
              <Prop icon={<ImageIcon size={15} />} label="Images">
                <InlineText value={task.images == null ? "" : String(task.images)} editable={access.edit} placeholder="0" numeric
                  onSave={(v) => run(() => updateTask(task.id, { images: v === "" ? null : Number(v) }))} />
              </Prop>
            )}
            {!personal && <Prop icon={<Users size={15} />} label="Assignees">
              <Popover disabled={!access.manage} width={260} trigger={({ toggle }) => (
                <button className={cx("btn -ml-2 h-auto min-h-7 flex-wrap py-1", !access.manage && "cursor-default hover:bg-transparent")} onClick={toggle}
                  title={access.manage ? "" : "Only the task's creator or an admin can change assignees"}>
                  {task.assignees.length ? task.assignees.map((a) => (
                    <span key={a} className="flex items-center gap-1"><Avatar user={userMap.get(a)} size={18} />{userMap.get(a)?.name}</span>
                  )) : <span className="text-faint">Empty</span>}
                </button>
              )}>
                <SelectList multi items={users.filter((u) => u.active || task.assignees.includes(u.id)).map((u) => ({ id: u.id, label: u.name, u }))} value={task.assignees}
                  render={(i) => <><Avatar user={(i as any).u} size={18} />{i.label}</>}
                  onPick={(id) => run(() => setAssignees(task.id, task.assignees.includes(id) ? task.assignees.filter((x) => x !== id) : [...task.assignees, id]))} />
              </Popover>
            </Prop>}
            <Prop icon={<CalendarPlus size={15} />} label="Start date">
              {access.edit ? (
                <input type="date" className="input -ml-2 h-7 w-auto border-transparent bg-transparent hover:bg-hover"
                  value={task.start_date ?? ""} onChange={(e) => run(() => updateTask(task.id, { start_date: e.target.value || null }))} />
              ) : <span>{task.start_date ? dayLabel(task.start_date, tz) : <span className="text-faint">Empty</span>}</span>}
            </Prop>
            <Prop icon={<CalendarCheck size={15} />} label="Done date">
              <span title="Set automatically when the status becomes Done, Preview Sent or Message Sent">
                {task.done_date ? dayLabel(task.done_date, tz) : <span className="text-faint">Set automatically</span>}
              </span>
            </Prop>
            <Prop icon={<Calendar size={15} />} label="Deadline">
              {access.edit ? (
                <input type="date" className={cx("input -ml-2 h-7 w-auto border-transparent bg-transparent hover:bg-hover", overdue && "text-danger")}
                  value={task.due_date ?? ""} onChange={(e) => run(() => updateTask(task.id, { due_date: e.target.value || null }))} />
              ) : <span className={cx(overdue && "text-danger")}>{task.due_date ? dayLabel(task.due_date, tz) : <span className="text-faint">Empty</span>}</span>}
            </Prop>
            <Prop icon={<Flag size={15} />} label="Priority">
              <Popover disabled={!access.edit} trigger={({ toggle }) => (
                <button className={cx("btn -ml-2", !access.edit && "cursor-default hover:bg-transparent")} onClick={toggle}><PriorityChip priority={task.priority} /></button>
              )}>
                {(close) => PRIORITIES.map((p) => (
                  <button key={p.id} className="menu-item" onClick={() => { close(); run(() => updateTask(task.id, { priority: p.id })); }}><PriorityChip priority={p.id} /></button>
                ))}
              </Popover>
            </Prop>
            <Prop icon={<Tag size={15} />} label="Tags"><TagEditor tags={tags} editable={access.edit} onChange={(t) => run(() => updateTask(task.id, { tags: t }))} /></Prop>
            <Prop icon={<Repeat size={15} />} label="Repeat">
              {access.edit ? (
                <select className="input -ml-2 h-7 w-auto border-transparent bg-transparent hover:bg-hover" value={task.recurrence ?? ""}
                  onChange={(e) => run(() => updateTask(task.id, { recurrence: e.target.value || null }))}>
                  <option value="">Doesn't repeat</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              ) : <span>{task.recurrence ?? <span className="text-faint">Doesn't repeat</span>}</span>}
            </Prop>
            <Prop icon={<UserRound size={15} />} label="Created by">
              <span className="flex items-center gap-1.5"><Avatar user={creator} size={18} />{creator?.name}<span className="whitespace-nowrap text-faint" title={dateTime(task.created_at, tz)}>· {dayLabel(dayKey(task.created_at, tz), tz)}</span></span>
            </Prop>
            {!personal && fields.map((f) => (
              <Prop key={f.id} icon={<FieldIcon type={f.type} />} label={f.name}><TaskFieldValue field={f} taskId={task.id} value={task.fields[f.id]} editable={access.edit} /></Prop>
            ))}
            {timeTracking && <Prop icon={<Clock3 size={15} />} label="Time logged"><span>{task.minutes ? minutesLabel(task.minutes) : <span className="text-faint">None yet</span>}</span></Prop>}
          </div></div>

          <div className="mt-7">
            <h2 className="section-title mb-1">Description</h2>
            <div className="-mx-[var(--bn-pad)]">
              <CollabEditor docName={`task:${task.id}`} editable={access.edit} onPresence={onPresence} restoreBlocks={restore}
                placeholder={access.edit ? "Add details, checklists, links… (shared and live-edited)" : "No description"} />
            </div>
          </div>

          <div className="mt-7">
            <WorkLog taskId={task.id} entries={entries} canEdit={access.edit} canManage={access.manage} />
          </div>
        </div>

        <aside className="no-print flex min-w-0 flex-col gap-7">
          <section>
            <h2 className="section-title mb-3">Comments</h2>
            <Comments targetType="task" targetId={task.id} initial={comments} />
          </section>
          <section>
            <h2 className="section-title mb-3">Activity</h2>
            <div className="flex flex-col gap-2 text-[13px]">
              {activity.map((a) => (
                <div key={a.id} className="flex gap-2">
                  <Avatar user={userMap.get(a.user_id)} size={18} />
                  <div className="min-w-0 flex-1">
                    <span className="font-medium">{userMap.get(a.user_id)?.name}</span> {describeActivity(a, userMap, false)}
                    <div className="text-xs text-faint">{relative(a.at, tz)}</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
          {views.count > 0 && (
            <section className="text-xs text-faint">
              <div className="mb-1 flex items-center gap-2">Viewed {views.count} {views.count === 1 ? "time" : "times"} <AvatarStack users={views.recent.map((v) => userMap.get(v.user_id))} size={18} max={6} /></div>
            </section>
          )}
        </aside>
      </div>
      <HistoryDialog open={historyOpen} onClose={() => setHistoryOpen(false)} entity="task" id={task.id}
        text={{ kind: "task", canRestore: access.edit, onRestore: (b) => { setRestore(b); setHistoryOpen(false); } }} />
    </div>
  );
}

function Prop({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="prop-row">
      <div className="prop-label" title={label}>{icon}<span className="truncate">{label}</span></div>
      <div className="flex min-w-0 flex-1 items-center text-[14px]">{children}</div>
    </div>
  );
}

function InlineText({ value, editable, placeholder, onSave, numeric }: { value: string; editable: boolean; placeholder: string; onSave: (v: string) => void; numeric?: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  if (!editable) return <span className={cx(!value && "text-faint")}>{value || "Empty"}</span>;
  return (
    <input className={cx("input -ml-2 h-7 border-transparent bg-transparent hover:bg-hover focus:bg-[var(--bg)]", numeric ? "w-24" : "w-full")}
      type={numeric ? "number" : "text"} min={0} value={v} placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => { if (v.trim() !== value) onSave(v.trim()); }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setV(value); (e.target as HTMLInputElement).blur(); } }} />
  );
}

function TagEditor({ tags, editable, onChange }: { tags: string[]; editable: boolean; onChange: (t: string[]) => void }) {
  const [adding, setAdding] = useState(false);
  const [v, setV] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-1">
      {tags.map((t) => (
        <span key={t} className="chip bg-subtle text-fg">
          {t}{editable && <button className="text-faint hover:text-fg" onClick={() => onChange(tags.filter((x) => x !== t))}>×</button>}
        </span>
      ))}
      {editable && (adding ? (
        <input autoFocus className="input h-6 w-28" value={v} onChange={(e) => setV(e.target.value)}
          onBlur={() => { if (v.trim()) onChange([...tags, v.trim()]); setV(""); setAdding(false); }}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setV(""); setAdding(false); } }} />
      ) : <button className="text-sm text-faint hover:text-fg" onClick={() => setAdding(true)}>{tags.length ? "+" : "Add tag"}</button>)}
    </div>
  );
}
