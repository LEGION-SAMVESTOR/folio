"use client";
import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, ArrowRight, Check, Copy, ImageIcon, Inbox, MessageCircleWarning } from "lucide-react";
import { AvatarStack, cx, useToast } from "../ui";
import { useSession } from "../session";
import { summaryMessage, type ClientSummary } from "@/lib/summary";
import { compareClients } from "@/lib/workcfg";
import { minutesLabel, timeOfDay } from "@/lib/time";
import { ClientChip, StatusChip, TeamChip, ink, tint } from "./chips";

function useMessage(dayLabel: string) {
  const { userMap, status, tz } = useSession();
  return (cards: ClientSummary[]) => summaryMessage(cards, {
    dayLabel, statusLabel: (id) => status(id).label, name: (id) => userMap.get(id)?.name ?? "Someone", time: (ms) => timeOfDay(ms, tz),
  });
}

function CopyMsg({ text, label, primary }: { text: string; label: string; primary?: boolean }) {
  const toast = useToast();
  const [ok, setOk] = useState(false);
  return (
    <button className={cx("btn h-8", primary ? "btn-primary" : "btn-outline")} onClick={async () => {
      try { await navigator.clipboard.writeText(text); } catch {
        const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
      }
      setOk(true); toast("Copied as a message"); setTimeout(() => setOk(false), 1500);
    }}>{ok ? <Check size={14} /> : <Copy size={14} />}{label}</button>
  );
}

export function ClientSummaryCards({ cards, dayLabel, lead }: { cards: ClientSummary[]; dayLabel: string; lead?: string }) {
  const { codeOrder, timeTracking, teamList } = useSession();
  const msg = useMessage(dayLabel);
  const sorted = [...cards].sort((a, b) => compareClients(
    { id: a.client_id, name: a.name, code: a.code, kind: a.kind, sort_order: 100 },
    { id: b.client_id, name: b.name, code: b.code, kind: b.kind, sort_order: 100 }, codeOrder));
  if (!sorted.length) return <div className="empty"><Inbox size={22} /><div className="text-sm">Nothing was logged on this day.</div></div>;
  return (
    <div className="flex flex-col gap-5">
      <div className="no-print flex flex-wrap items-center gap-2"><span className="mr-auto text-sm text-muted">{lead}</span><CopyMsg primary text={msg(sorted)} label="Copy all as message" /></div>
      {sorted.map((c) => <Card key={c.client_id} c={c} text={msg([c])} timeTracking={timeTracking} teams={teamList.length > 1} />)}
    </div>
  );
}

function Card({ c, text, timeTracking, teams }: { c: ClientSummary; text: string; timeTracking: boolean; teams: boolean }) {
  const { userMap, tz, status } = useSession();
  return (
    <article className="panel break-inside-avoid overflow-hidden rounded-[var(--radius-lg)] border border-line bg-card shadow-[var(--shadow-sm)]">
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2.5" style={{ background: tint(c.color, 0.08) }}>
        {c.code && <ClientChip short name={c.name} color={c.color} code={c.code} />}
        <Link href={`/clients/${c.client_id}`} className="font-display text-[length:var(--text-lg)] font-semibold hover:underline">{c.name}</Link>
        <span className="text-xs text-muted">{c.tasks.length} task{c.tasks.length === 1 ? "" : "s"} · {c.entries} entr{c.entries === 1 ? "y" : "ies"}{timeTracking && c.minutes ? ` · ${minutesLabel(c.minutes)}` : ""}</span>
        {c.blockers > 0 && <span className="chip" style={{ background: "color-mix(in srgb, var(--danger) 14%, transparent)", color: ink("var(--danger)") }}><AlertTriangle size={11} />{c.blockers} blocker{c.blockers === 1 ? "" : "s"}</span>}
        {c.feedback > 0 && <span className="chip" style={{ background: "color-mix(in srgb, var(--entry-feedback, #9065b0) 14%, transparent)", color: ink("var(--entry-feedback, #9065b0)") }}><MessageCircleWarning size={11} />{c.feedback} feedback</span>}
        <span className="ml-auto flex items-center gap-3">
          <AvatarStack users={c.people.map((p) => userMap.get(p))} size={22} max={5} />
          <span className="no-print"><CopyMsg text={text} label="Copy" /></span>
        </span>
      </header>
      <div className="divide-y divide-[var(--border)]">
        {c.tasks.map((t) => (
          <div key={t.task_id} className="px-4 py-3">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <Link href={`/tasks/${t.task_id}`} className="font-medium hover:underline">{t.title}</Link>
              {teams && <TeamChip team={t.team} />}
              {t.status && <StatusChip status={t.status} />}
              {t.pending && <span className="text-xs text-muted">· {t.pending}</span>}
            </div>
            <ul className="flex flex-col gap-1.5 border-l-2 border-line pl-3">
              {t.entries.map((e, i) => {
                const flag = e.type === "blocker" ? "var(--danger)" : e.type === "feedback" ? "var(--entry-feedback, #9065b0)" : null;
                return (
                  <li key={i} className={cx("text-[13.5px] leading-snug", flag && "-ml-[14px] rounded-r-[var(--radius-sm)] border-l-2 py-1 pl-3 pr-2")}
                    style={flag ? { borderColor: flag, background: `color-mix(in srgb, ${flag} 8%, transparent)` } : undefined}>
                    {flag && <b className="mr-1" style={{ color: ink(flag) }}>{e.type === "blocker" ? "Blocker:" : "Client feedback:"}</b>}
                    <span className="whitespace-pre-line">{e.text || <span className="text-muted">Images added</span>}</span>
                    {e.images > 0 && <span className="ml-1.5 inline-flex items-center gap-0.5 text-xs text-muted"><ImageIcon size={11} />{e.images}</span>}
                    <span className="ml-2 whitespace-nowrap text-xs text-faint">{userMap.get(e.author_id)?.name} · {timeOfDay(e.at, tz)}</span>
                  </li>
                );
              })}
              {t.changes.map((ch, i) => (
                <li key={`c${i}`} className="flex items-center gap-1.5 text-xs text-muted">
                  {ch.to === "created" ? <>Task created by {userMap.get(ch.user_id)?.name}</> : <>
                    <span>{status(ch.from).label}</span><ArrowRight size={11} /><b className="text-fg">{status(ch.to).label}</b>
                    <span className="text-faint">· {userMap.get(ch.user_id)?.name}</span>
                  </>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </article>
  );
}
