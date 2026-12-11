"use client";
import { useEffect, useRef, useState } from "react";
import { Check, CornerDownRight, MoreHorizontal, RotateCcw, Trash2 } from "lucide-react";
import { Avatar, cx, MenuItem, Popover, useAction } from "../ui";
import { useSession } from "../session";
import { addComment, deleteComment, resolveComment, type CommentRow } from "@/app/actions/social";
import { dateTime, relative } from "@/lib/time";

export function renderCommentBody(body: string) {
  const parts: React.ReactNode[] = [];
  const re = /@\[([^\]]+)\]\(user:[a-z0-9]+\)/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(body))) {
    if (m.index > last) parts.push(body.slice(last, m.index));
    parts.push(<span key={i++} className="font-medium text-accent">@{m[1]}</span>);
    last = m.index + m[0].length;
  }
  parts.push(body.slice(last));
  return parts;
}

export function Comments({ targetType, targetId, initial, canComment = true }: { targetType: "task" | "page"; targetId: string; initial: CommentRow[]; canComment?: boolean }) {
  const [showResolved, setShowResolved] = useState(false);
  const roots = initial.filter((c) => !c.parent_id && (showResolved || !c.resolved_at));
  const resolvedCount = initial.filter((c) => !c.parent_id && c.resolved_at).length;
  return (
    <div className="flex flex-col gap-3">
      {roots.map((c) => (
        <Thread key={c.id} root={c} replies={initial.filter((r) => r.parent_id === c.id)} targetType={targetType} targetId={targetId} canComment={canComment} />
      ))}
      {resolvedCount > 0 && (
        <button className="self-start text-xs text-muted hover:underline" onClick={() => setShowResolved(!showResolved)}>
          {showResolved ? "Hide" : "Show"} {resolvedCount} resolved
        </button>
      )}
      {canComment && <CommentBox targetType={targetType} targetId={targetId} placeholder="Add a comment… use @ to mention" />}
    </div>
  );
}

function Thread({ root, replies, targetType, targetId, canComment }: { root: CommentRow; replies: CommentRow[]; targetType: "task" | "page"; targetId: string; canComment: boolean }) {
  const [replying, setReplying] = useState(false);
  return (
    <div className={cx("rounded-lg border border-line p-3", root.resolved_at && "bg-subtle")}>
      <CommentItem c={root} canComment={canComment} />
      {replies.map((r) => <div key={r.id} className="mt-3 pl-7"><CommentItem c={r} canComment={canComment} /></div>)}
      {canComment && (replying
        ? <div className="mt-2 pl-7"><CommentBox targetType={targetType} targetId={targetId} parentId={root.id} autoFocus onDone={() => setReplying(false)} placeholder="Reply…" /></div>
        : <button className="mt-2 flex items-center gap-1 pl-7 text-xs text-muted hover:text-fg" onClick={() => setReplying(true)}><CornerDownRight size={12} />Reply</button>)}
    </div>
  );
}

function CommentItem({ c, canComment }: { c: CommentRow; canComment: boolean }) {
  const { userMap, me, tz } = useSession();
  const { run } = useAction();
  const u = userMap.get(c.author_id);
  return (
    <div className="group flex gap-2">
      <Avatar user={u} size={22} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-sm">
          <span className="font-medium">{u?.name ?? "Someone"}</span>
          <span className="text-xs text-faint" title={dateTime(c.created_at, tz)}>{relative(c.created_at, tz)}</span>
          {c.resolved_at && <span className="text-xs text-[var(--success)]">Resolved</span>}
          <span className="ml-auto opacity-0 group-hover:opacity-100">
            <Popover align="end" trigger={({ toggle }) => <button title="More options" className="icon-btn" onClick={toggle}><MoreHorizontal size={14} /></button>}>
              {(close) => (
                <>
                  {!c.parent_id && canComment && (
                    <MenuItem icon={c.resolved_at ? <RotateCcw size={14} /> : <Check size={14} />} onClick={() => { close(); run(() => resolveComment(c.id, !c.resolved_at)); }}>
                      {c.resolved_at ? "Re-open" : "Resolve"}
                    </MenuItem>
                  )}
                  {(c.author_id === me.id || me.is_admin) && <MenuItem icon={<Trash2 size={14} />} danger onClick={() => { close(); run(() => deleteComment(c.id)); }}>Delete</MenuItem>}
                </>
              )}
            </Popover>
          </span>
        </div>
        <div className="mt-0.5 whitespace-pre-wrap break-words text-[14px]">{renderCommentBody(c.body)}</div>
      </div>
    </div>
  );
}

function CommentBox({ targetType, targetId, parentId, placeholder, autoFocus, onDone }: { targetType: "task" | "page"; targetId: string; parentId?: string; placeholder?: string; autoFocus?: boolean; onDone?: () => void }) {
  const { me, users } = useSession();
  const { run, pending } = useAction();
  const [text, setText] = useState("");
  const [mention, setMention] = useState<{ q: string; start: number } | null>(null);
  const [hi, setHi] = useState(0);
  const ta = useRef<HTMLTextAreaElement>(null);
  const matches = mention ? users.filter((u) => u.active && u.name.toLowerCase().includes(mention.q.toLowerCase())).slice(0, 6) : [];

  useEffect(() => {
    if (ta.current) { ta.current.style.height = "auto"; ta.current.style.height = ta.current.scrollHeight + "px"; }
  }, [text]);

  function onChange(v: string, caret: number) {
    setText(v);
    const before = v.slice(0, caret);
    const m = /(^|\s)@([\w .-]{0,30})$/.exec(before);
    if (m) { setMention({ q: m[2], start: caret - m[2].length - 1 }); setHi(0); } else setMention(null);
  }
  function pick(u: { id: string; name: string }) {
    if (!mention || !ta.current) return;
    const caret = ta.current.selectionStart;
    const token = `@[${u.name}](user:${u.id}) `;
    setText(text.slice(0, mention.start) + token + text.slice(caret));
    setMention(null);
    requestAnimationFrame(() => ta.current?.focus());
  }
  async function submit() {
    if (!text.trim()) return;
    const ok = await run(() => addComment(targetType, targetId, text, parentId));
    if (ok) { setText(""); onDone?.(); }
  }
  const display = text; // tokens shown raw while typing; rendered nicely after posting

  return (
    <div className="relative flex gap-2">
      <Avatar user={me} size={22} />
      <div className="flex-1">
        <textarea
          ref={ta} rows={1} autoFocus={autoFocus} value={display} placeholder={placeholder}
          className="input min-h-[34px] resize-none"
          onChange={(e) => onChange(e.target.value, e.target.selectionStart)}
          onKeyDown={(e) => {
            if (mention && matches.length) {
              if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => (h + 1) % matches.length); return; }
              if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => (h - 1 + matches.length) % matches.length); return; }
              if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pick(matches[hi]); return; }
              if (e.key === "Escape") { setMention(null); return; }
            }
            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); }
            if (e.key === "Escape") onDone?.();
          }}
        />
        {mention && matches.length > 0 && (
          <div className="menu absolute left-8 top-full z-50 mt-1">
            {matches.map((u, i) => (
              <button key={u.id} type="button" className="menu-item" data-active={i === hi} onMouseDown={(e) => { e.preventDefault(); pick(u); }}>
                <Avatar user={u} size={18} />{u.name}
              </button>
            ))}
          </div>
        )}
        {text.trim() && (
          <div className="mt-1 flex justify-end gap-1">
            {onDone && <button className="btn h-7" onClick={onDone}>Cancel</button>}
            <button className="btn btn-primary h-7" disabled={pending} onClick={submit}>{parentId ? "Reply" : "Comment"}</button>
          </div>
        )}
      </div>
    </div>
  );
}
