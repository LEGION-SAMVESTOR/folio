"use client";
import { filterSuggestionItems, insertOrUpdateBlockForSlashMenu } from "@blocknote/core";
import { getDefaultReactSlashMenuItems, SuggestionMenuController, type DefaultReactSuggestionItem } from "@blocknote/react";
import { Briefcase, CalendarDays, CheckSquare, FileText, MessageSquareWarning } from "lucide-react";
import type { FolioEditor } from "./schema";
import { useSession } from "../session";
import { fillOf } from "@/lib/appearance";
import { dayKey, dayLabel, addDays } from "@/lib/time";

export async function uploadFile(file: File): Promise<string> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch("/api/upload", { method: "POST", body: fd });
  if (!res.ok) throw new Error((await res.text()) || "Upload failed");
  return (await res.json()).url;
}

function slashItems(editor: FolioEditor): DefaultReactSuggestionItem[] {
  const callout: DefaultReactSuggestionItem = {
    title: "Callout",
    subtext: "Make writing stand out",
    aliases: ["callout", "note", "info", "warning", "tip"],
    group: "Basic blocks",
    icon: <MessageSquareWarning size={18} />,
    onItemClick: () => insertOrUpdateBlockForSlashMenu(editor, { type: "callout" } as any),
  };
  const items = getDefaultReactSlashMenuItems(editor);
  const idx = items.findIndex((i) => i.group !== "Headings" && i.group !== "Basic blocks" && items.indexOf(i) > 3);
  items.splice(idx === -1 ? items.length : idx, 0, callout);
  return items;
}

export function EditorMenus({ editor }: { editor: FolioEditor }) {
  const { users, tz } = useSession();
  return (
    <>
      <SuggestionMenuController triggerCharacter="/" getItems={async (q) => filterSuggestionItems(slashItems(editor), q)} />
      <SuggestionMenuController
        triggerCharacter="@"
        getItems={async (q) => {
          const people: DefaultReactSuggestionItem[] = users.filter((u) => u.active && u.name.toLowerCase().includes(q.toLowerCase())).slice(0, 6).map((u) => ({
            title: u.name, group: "People",
            icon: <span className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold" style={fillOf(u.color)}>{u.name[0]}</span>,
            onItemClick: () => editor.insertInlineContent([{ type: "mention", props: { userId: u.id, name: u.name } } as any, " "]),
          }));
          const today = dayKey(Date.now(), tz);
          const dates: DefaultReactSuggestionItem[] = [["Today", today], ["Tomorrow", addDays(today, 1)], ["Next week", addDays(today, 7)]]
            .filter(([l]) => !q || l.toLowerCase().startsWith(q.toLowerCase()))
            .map(([l, d]) => ({
              title: l, subtext: dayLabel(d, tz), group: "Date", icon: <CalendarDays size={16} />,
              onItemClick: () => editor.insertInlineContent([{ type: "dateMention", props: { date: dayLabel(d, tz) } } as any, " "]),
            }));
          let links: DefaultReactSuggestionItem[] = [];
          if (q.length >= 1) {
            try {
              const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
              const hits: { kind: string; ref_id: string; title: string; subtitle?: string }[] = res.ok ? await res.json() : [];
              links = hits.slice(0, 6).map((h) => ({
                title: h.title || "Untitled", subtext: h.subtitle, group: "Link to page / task",
                icon: h.kind === "task" ? <CheckSquare size={16} /> : h.kind === "client" ? <Briefcase size={16} /> : <FileText size={16} />,
                onItemClick: () => editor.insertInlineContent([{ type: "pageMention", props: { pageId: h.ref_id, title: h.title, kind: h.kind === "row" ? "page" : h.kind } } as any, " "]),
              }));
            } catch {}
          }
          return [...people, ...links, ...dates];
        }}
      />
    </>
  );
}
