"use client";
// End-of-day check-in review: at the team's set time everyone confirms their own tasks before the check-in goes out.
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ClipboardCheck, Clock3 } from "lucide-react";
import { Avatar, Modal, Popover, cx, useAction } from "../ui";
import { useSession } from "../session";
import { updateTask } from "@/app/actions/work";
import { confirmReview } from "@/app/actions/checkins";
import type { TaskWithMeta } from "@/lib/types";
import { timeOfDay, todayKey, weekday } from "@/lib/time";
import { AgeChip, ClientChip, StatusChip } from "./chips";
import { useStatusChange } from "./StatusChange";
import { useTaskPanel } from "./TaskPanel";

export type ReviewConfig = { time: string | null; days: number[] };
type Data = { day: string; confirmedAt: number | null; tasks: TaskWithMeta[]; parked: number };

const SNOOZE = "folio-review-snooze";
export const openReview = () => window.dispatchEvent(new Event("folio-review"));
const clock = (tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
const typing = () => { const el = document.activeElement as HTMLElement | null; return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)); };

async function load(): Promise<Data | null> {
  try { const r = await fetch("/api/review"); return r.ok ? await r.json() : null; } catch { return null; }
}

export function ReviewPrompt({ config }: { config: ReviewConfig }) {
  const { tz } = useSession();
  const stamp = useTaskPanel()?.stamp;
  const { run, pending } = useAction();
  const [data, setData] = useState<Data | null>(null);
  const [open, setOpen] = useState(false);
  const doneDay = useRef("");

  const snooze = useCallback((minutes: number) => {
    setOpen(false);
    try { localStorage.setItem(SNOOZE, String(Date.now() + minutes * 60_000)); } catch {}
  }, []);

  useEffect(() => {
    const show = async () => { const d = await load(); if (d) { setData(d); setOpen(true); } };
    window.addEventListener("folio-review", show);
    if (new URLSearchParams(location.search).get("review") === "1") show();
    return () => window.removeEventListener("folio-review", show);
  }, []);

  useEffect(() => {
    if (!config.time) return;
    let busy = false;
    const tick = async () => {
      const day = todayKey(tz);
      if (busy || doneDay.current === day || clock(tz) < config.time! || !config.days.includes(weekday(day))) return;
      try { if (Number(localStorage.getItem(SNOOZE) ?? 0) > Date.now()) return; } catch {}
      if (typing() || document.querySelector(".modal-back, .menu")) return; // not in the middle of something
      busy = true;
      const d = await load();
      busy = false;
      if (!d) return;
      if (d.confirmedAt) { doneDay.current = day; return; }
      if (!d.tasks.length) return snooze(10);
      setData(d);
      setOpen(true);
    };
    const first = setTimeout(tick, 1500);
    const every = setInterval(tick, 30_000);
    return () => { clearTimeout(first); clearInterval(every); };
  }, [config, tz, snooze]);

  // keep the open list in step with saved changes
  useEffect(() => { if (open) load().then((d) => d && setData(d)); }, [stamp, open]);

  if (!data) return null;
  return (
    <Modal open={open} onClose={() => snooze(15)} width={760} title={<span className="flex items-center gap-2"><ClipboardCheck size={17} />Check-in review</span>}>
      <div className="flex flex-col gap-4 p-5">
        <p className="text-sm text-muted">
          {data.confirmedAt ? <>You confirmed at {timeOfDay(data.confirmedAt, tz)}. You can still change anything below.</> : <>Is this right for today's check-in? Fix any status or note, then confirm.</>}
        </p>
        <div className="divide-y divide-[var(--border)] rounded-[var(--radius)] border border-line">
          {data.tasks.map((t) => <ReviewRow key={t.id} t={t} />)}
          {!data.tasks.length && <div className="px-4 py-8 text-center text-sm text-muted">You have no open tasks to review.</div>}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {data.parked > 0 && <span className="mr-auto text-xs text-muted">{data.parked} on Hold or Paused not shown</span>}
          <button className="btn h-9" onClick={() => snooze(15)}><Clock3 size={14} />{data.confirmedAt ? "Close" : "Remind me in 15 minutes"}</button>
          <button className="btn btn-primary h-9" disabled={pending} onClick={async () => { if (await run(() => confirmReview(), "Check-in confirmed")) { doneDay.current = data.day; setOpen(false); } }}><Check size={15} />{data.confirmedAt ? "Confirm again" : "Looks right, confirm"}</button>
        </div>
      </div>
    </Modal>
  );
}

function ReviewRow({ t }: { t: TaskWithMeta }) {
  const { statusesForTeam } = useSession();
  const { run } = useAction();
  const changeStatus = useStatusChange();
  const [note, setNote] = useState(t.pending);
  useEffect(() => setNote(t.pending), [t.pending]);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
      <div className="min-w-[200px] flex-1">
        <div className="font-medium leading-snug">{t.title}</div>
        <div className="mt-1 flex items-center gap-1.5"><ClientChip short name={t.client_name} color={t.client_color} code={t.client_code} kind={t.client_kind} /><AgeChip task={t} /></div>
      </div>
      <Popover trigger={({ toggle }) => <button className="btn h-9 border border-line" onClick={toggle} title="Change status"><StatusChip status={t.status} /></button>}>
        {(close) => statusesForTeam(t.team).map((s) => <button key={s.id} className="menu-item" onClick={() => { close(); changeStatus(t, s.id); }}><StatusChip status={s.id} /></button>)}
      </Popover>
      <input className="input h-9 w-full sm:w-[230px]" aria-label={`Pending note for ${t.title}`} placeholder="Pending note" value={note} onChange={(e) => setNote(e.target.value)}
        onBlur={() => { if (note.trim() !== t.pending) run(() => updateTask(t.id, { pending: note.trim() })); }}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
    </div>
  );
}

const hm = (time: string) => { const [h, m] = time.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };

/** Who has confirmed today, on the Check-ins page. */
export function ReviewStrip({ config, people }: { config: ReviewConfig; people: { id: string; confirmedAt: number | null }[] }) {
  const { userMap, tz, me } = useSession();
  if (!config.time) return null;
  const left = people.filter((p) => !p.confirmedAt);
  const mine = people.find((p) => p.id === me.id);
  return (
    <div className="card flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[var(--radius-lg)] border border-line bg-card px-4 py-3">
      <div className="min-w-[200px] flex-1">
        <div className="text-sm font-semibold">{!people.length ? "No one has open tasks to review" : left.length ? `${people.length - left.length} of ${people.length} confirmed` : "Everyone has confirmed"}</div>
        <div className="text-xs text-muted">{left.length ? `Waiting for ${left.map((p) => userMap.get(p.id)?.name).join(", ")}. ` : ""}Review opens at {hm(config.time)}.</div>
      </div>
      <div className="flex items-center gap-1.5">
        {people.map((p) => (
          <span key={p.id} className={cx("relative", !p.confirmedAt && "grayscale")} title={`${userMap.get(p.id)?.name}: ${p.confirmedAt ? `confirmed at ${timeOfDay(p.confirmedAt, tz)}` : "not confirmed yet"}`}>
            <Avatar user={userMap.get(p.id)} size={28} />
            {p.confirmedAt && <span className="absolute -bottom-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center on-fill rounded-full bg-[var(--success)] text-[var(--success-fg)]"><Check size={9} strokeWidth={4} /></span>}
          </span>
        ))}
      </div>
      <button className={cx("btn h-9", mine && !mine.confirmedAt ? "btn-primary" : "btn-outline")} onClick={openReview}><ClipboardCheck size={15} />Review my tasks</button>
    </div>
  );
}
