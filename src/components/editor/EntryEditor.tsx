"use client";
import "@blocknote/core/fonts/inter.css";
import "@blocknote/mantine/style.css";
import { forwardRef, useImperativeHandle } from "react";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/mantine";
import { syntaxHighlighter } from "@blocknote/code-block";
import { schema, type FolioBlock } from "./schema";
import { EditorMenus, uploadFile } from "./EditorMenus";
import { useIsDark } from "./useIsDark";

export type EntryEditorHandle = {
  getContent: () => { json: string; text: string; empty: boolean };
  clear: () => void;
  focus: () => void;
};

function blocksText(blocks: FolioBlock[]): string {
  const out: string[] = [];
  const walk = (bs: any[]) => {
    for (const b of bs) {
      if (Array.isArray(b.content)) {
        out.push(b.content.map((c: any) => c.type === "text" ? c.text : c.type === "link" ? c.content.map((x: any) => x.text).join("") : c.type === "mention" ? "@" + c.props.name : c.type === "pageMention" ? c.props.title : c.type === "dateMention" ? c.props.date : "").join(""));
      } else if (b.content?.type === "tableContent") {
        for (const r of b.content.rows) out.push(r.cells.map((cell: any) => (Array.isArray(cell) ? cell : cell.content ?? []).map((c: any) => c.text ?? "").join("")).join(" | "));
      } else if (b.props?.name || b.props?.caption) out.push(b.props.caption || b.props.name);
      if (b.children?.length) walk(b.children);
    }
  };
  walk(blocks);
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export const EntryEditor = forwardRef<EntryEditorHandle, { initial?: string; placeholder?: string; onSubmit?: () => void }>(
  function EntryEditor({ initial, placeholder, onSubmit }, ref) {
    const editor = useCreateBlockNote({
      schema,
      uploadFile,
      initialContent: initial ? JSON.parse(initial) : undefined,
      placeholders: { default: placeholder ?? "What did you do? Type '/' for blocks, '@' to mention", emptyDocument: placeholder ?? "What did you do? Type '/' for blocks, '@' to mention" },
      extensions: [syntaxHighlighter],
    });
    const dark = useIsDark();
    useImperativeHandle(ref, () => ({
      getContent: () => {
        const blocks = editor.document as FolioBlock[];
        const text = blocksText(blocks);
        const hasMedia = JSON.stringify(blocks).match(/"type":"(image|file|video|audio|table)"/);
        return { json: JSON.stringify(blocks), text, empty: !text && !hasMedia };
      },
      clear: () => editor.replaceBlocks(editor.document, [{ type: "paragraph" }]),
      focus: () => editor.focus(),
    }), [editor]);
    return (
      <div
        className="entry-editor"
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); onSubmit?.(); }
        }}
      >
        <BlockNoteView editor={editor} theme={dark ? "dark" : "light"} slashMenu={false} sideMenu={false}>
          <EditorMenus editor={editor} />
        </BlockNoteView>
      </div>
    );
  },
);
