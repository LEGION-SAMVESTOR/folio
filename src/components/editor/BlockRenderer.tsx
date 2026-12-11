"use client";
// Fast read-only renderer for BlockNote JSON (used for entry feeds, timelines and day history,
// where mounting a full editor per item would be slow).
import { Fragment, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronRight, FileIcon } from "lucide-react";
import { inkOf } from "@/lib/appearance";

const COLORS: Record<string, string> = {
  gray: "#9b9a97", brown: "#64473a", red: "#e03e3e", orange: "#d9730d", yellow: "#dfab01", green: "#0f7b6c", blue: "#0b6e99", purple: "#6940a5", pink: "#ad1a72",
};
const BG: Record<string, string> = {
  gray: "rgba(120,119,116,0.15)", brown: "rgba(159,107,83,0.15)", red: "rgba(224,62,62,0.15)", orange: "rgba(217,115,13,0.15)", yellow: "rgba(223,171,1,0.2)",
  green: "rgba(15,123,108,0.15)", blue: "rgba(11,110,153,0.15)", purple: "rgba(105,64,165,0.15)", pink: "rgba(173,26,114,0.15)",
};

function Inline({ content }: { content: any[] }) {
  return (
    <>
      {content.map((c, i) => {
        if (c.type === "text") return <Styled key={i} text={c.text} styles={c.styles} />;
        if (c.type === "link") return <a key={i} href={c.href} target="_blank" rel="noreferrer" className="underline decoration-[var(--border-strong)]"><Inline content={c.content} /></a>;
        if (c.type === "mention") return <span key={i} className="font-medium text-accent">@{c.props.name}</span>;
        if (c.type === "dateMention") return <span key={i} className="text-muted">@{c.props.date}</span>;
        if (c.type === "pageMention") {
          const { pageId, title, kind } = c.props;
          const href = kind === "task" ? `/tasks/${pageId}` : kind === "client" ? `/clients/${pageId}` : `/p/${pageId}`;
          return <a key={i} href={href} className="font-medium underline decoration-[var(--border-strong)]">↗ {title || "Untitled"}</a>;
        }
        return null;
      })}
    </>
  );
}

function Styled({ text, styles = {} }: { text: string; styles?: Record<string, any> }) {
  const st: CSSProperties = {};
  if (styles.bold) st.fontWeight = 600;
  if (styles.italic) st.fontStyle = "italic";
  const deco = [styles.underline && "underline", styles.strike && "line-through"].filter(Boolean).join(" ");
  if (deco) st.textDecoration = deco;
  if (styles.textColor && styles.textColor !== "default") st.color = inkOf(COLORS[styles.textColor] ?? "currentColor");
  if (styles.backgroundColor && styles.backgroundColor !== "default") st.background = BG[styles.backgroundColor];
  const parts = text.split("\n");
  const node = parts.map((p, i) => <Fragment key={i}>{i > 0 && <br />}{p}</Fragment>);
  if (styles.code) return <code className="rounded bg-subtle px-1 py-0.5 font-mono text-[0.85em] text-[var(--danger)]" style={st}>{node}</code>;
  return <span style={st}>{node}</span>;
}

function blockStyle(props: any): CSSProperties {
  const st: CSSProperties = {};
  if (props?.textColor && props.textColor !== "default") st.color = inkOf(COLORS[props.textColor] ?? "currentColor");
  if (props?.backgroundColor && props.backgroundColor !== "default") st.background = BG[props.backgroundColor];
  if (props?.textAlignment && props.textAlignment !== "left") st.textAlign = props.textAlignment;
  return st;
}

function cellContent(cell: any): any[] {
  if (Array.isArray(cell)) return cell;
  return cell?.content ?? [];
}

function Block({ b, index, siblings }: { b: any; index: number; siblings: any[] }) {
  const [open, setOpen] = useState(false);
  const kids = b.children?.length ? <div className="pl-6"><Blocks blocks={b.children} /></div> : null;
  const content = Array.isArray(b.content) ? <Inline content={b.content} /> : null;
  const st = blockStyle(b.props);
  switch (b.type) {
    case "heading": {
      const size = { 1: "text-[1.6em] mt-4", 2: "text-[1.3em] mt-3", 3: "text-[1.12em] mt-2" }[b.props?.level as 1 | 2 | 3] ?? "text-[1.1em]";
      if (b.props?.isToggleable) {
        return <div><div className={`flex items-center gap-1 font-semibold ${size}`} style={st}><button onClick={() => setOpen(!open)}><ChevronRight size={16} className={open ? "rotate-90" : ""} /></button>{content}</div>{open && kids}</div>;
      }
      return <><div className={`font-semibold leading-tight ${size}`} style={st}>{content}</div>{kids}</>;
    }
    case "bulletListItem":
      return <div className="flex gap-2" style={st}><span className="select-none">•</span><div className="min-w-0 flex-1">{content}{kids}</div></div>;
    case "numberedListItem": {
      let n = 1;
      for (let i = index - 1; i >= 0 && siblings[i].type === "numberedListItem"; i--) n++;
      if (b.props?.start && index === 0) n = b.props.start;
      return <div className="flex gap-2" style={st}><span className="select-none tabular-nums">{n}.</span><div className="min-w-0 flex-1">{content}{kids}</div></div>;
    }
    case "checkListItem":
      return (
        <div className="flex gap-2" style={st}>
          <span className={`mt-[3px] flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border ${b.props?.checked ? "on-fill border-transparent bg-accent text-[var(--accent-fg)]" : "border-control"}`}>
            {b.props?.checked && <svg width="10" height="10" viewBox="0 0 12 12"><path d="M2 6l3 3 5-6" stroke="currentColor" strokeWidth="2" fill="none" /></svg>}
          </span>
          <div className={`min-w-0 flex-1 ${b.props?.checked ? "text-muted line-through" : ""}`}>{content}{kids}</div>
        </div>
      );
    case "toggleListItem":
      return <div><div className="flex gap-1" style={st}><button onClick={() => setOpen(!open)} className="mt-0.5 h-5"><ChevronRight size={16} className={open ? "rotate-90" : ""} /></button><div className="flex-1">{content}</div></div>{open && kids}</div>;
    case "quote":
      return <blockquote className="border-l-[3px] border-fg pl-3" style={st}>{content}{kids}</blockquote>;
    case "callout":
      return <div className="flex gap-2 rounded-md bg-subtle p-3" style={st}><span>{b.props?.emoji}</span><div className="flex-1">{content}{kids}</div></div>;
    case "codeBlock":
      return <pre className="overflow-x-auto rounded-md bg-subtle p-3 font-mono text-[13px]"><code>{(b.content ?? []).map((c: any) => c.text).join("")}</code></pre>;
    case "divider":
      return <hr className="my-2 border-line" />;
    case "image":
      return b.props?.url ? (
        <figure className="my-1">
          <a href={b.props.url} target="_blank" rel="noreferrer"><img src={b.props.url} alt={b.props.caption || ""} className="max-h-[420px] max-w-full rounded-md border border-line" style={{ width: b.props.previewWidth ? Math.min(b.props.previewWidth, 720) : undefined }} /></a>
          {b.props.caption && <figcaption className="mt-1 text-xs text-muted">{b.props.caption}</figcaption>}
        </figure>
      ) : null;
    case "video":
      return b.props?.url ? <video src={b.props.url} controls className="max-h-[420px] max-w-full rounded-md" /> : null;
    case "audio":
      return b.props?.url ? <audio src={b.props.url} controls /> : null;
    case "file":
      return b.props?.url ? (
        <a href={b.props.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-md border border-line px-3 py-1.5 hover:bg-hover">
          <FileIcon size={15} />{b.props.name || "File"}
        </a>
      ) : null;
    case "table": {
      const rows = b.content?.rows ?? [];
      const headerRows = b.content?.headerRows ?? 0;
      return (
        <div className="overflow-x-auto">
          <table className="border-collapse text-[0.95em]">
            <tbody>
              {rows.map((r: any, ri: number) => (
                <tr key={ri}>
                  {r.cells.map((cell: any, ci: number) => {
                    const Tag = ri < headerRows ? "th" : "td";
                    return <Tag key={ci} className={`border border-line px-2 py-1 text-left align-top ${ri < headerRows ? "bg-subtle font-semibold" : ""}`}><Inline content={cellContent(cell)} /></Tag>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    case "pageBreak":
      return <hr className="my-2 border-dashed border-line" />;
    default:
      return <><div className="min-h-[1.5em]" style={st}>{content}</div>{kids}</>;
  }
}

export function Blocks({ blocks }: { blocks: any[] }) {
  // drop trailing empty paragraphs
  let end = blocks.length;
  while (end > 0 && blocks[end - 1].type === "paragraph" && !(blocks[end - 1].content?.length) && !blocks[end - 1].children?.length) end--;
  const list = blocks.slice(0, end);
  return <div className="flex flex-col gap-[3px] leading-[1.55]">{list.map((b, i) => <Block key={b.id ?? i} b={b} index={i} siblings={list} />)}</div>;
}

export function BlockRenderer({ json, fallback }: { json: string; fallback?: ReactNode }) {
  try {
    const blocks = JSON.parse(json);
    if (!Array.isArray(blocks)) return <>{fallback}</>;
    return <Blocks blocks={blocks} />;
  } catch {
    return <>{fallback}</>;
  }
}
