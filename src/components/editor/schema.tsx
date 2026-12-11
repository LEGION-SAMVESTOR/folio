import {
  BlockNoteSchema, createCodeBlockSpec, defaultBlockSpecs, defaultInlineContentSpecs, defaultProps,
} from "@blocknote/core";
import { createReactBlockSpec, createReactInlineContentSpec } from "@blocknote/react";
import { codeBlockOptions } from "@blocknote/code-block";

const CALLOUT_BG: Record<string, string> = {
  default: "var(--bg-subtle)", gray: "rgba(120,119,116,0.12)", brown: "rgba(159,107,83,0.12)", orange: "rgba(217,115,13,0.12)",
  yellow: "rgba(223,171,1,0.14)", green: "rgba(15,123,108,0.12)", blue: "rgba(11,110,153,0.12)", purple: "rgba(105,64,165,0.12)",
  pink: "rgba(173,26,114,0.12)", red: "rgba(224,62,62,0.12)",
};

export const Callout = createReactBlockSpec(
  {
    type: "callout",
    propSchema: { textColor: defaultProps.textColor, emoji: { default: "💡" }, tone: { default: "default" } },
    content: "inline",
  },
  {
    render: ({ block, editor, contentRef }) => (
      <div style={{ display: "flex", gap: 10, padding: "12px 14px", borderRadius: 6, width: "100%", background: CALLOUT_BG[block.props.tone] ?? CALLOUT_BG.default }}>
        <button
          contentEditable={false}
          title="Change icon / colour"
          style={{ fontSize: 18, lineHeight: "24px", cursor: editor.isEditable ? "pointer" : "default", userSelect: "none" }}
          onClick={() => {
            if (!editor.isEditable) return;
            const emojis = ["💡", "📌", "⚠️", "✅", "❗", "🔥", "📝", "🚀", "ℹ️", "🎯"];
            const tones = Object.keys(CALLOUT_BG);
            const i = emojis.indexOf(block.props.emoji);
            const next = emojis[(i + 1) % emojis.length];
            const tone = tones[(tones.indexOf(block.props.tone) + (next === emojis[0] ? 1 : 0)) % tones.length];
            editor.updateBlock(block, { props: { emoji: next, tone } });
          }}
        >
          {block.props.emoji}
        </button>
        <div ref={contentRef} style={{ flex: 1, minWidth: 0, lineHeight: "24px" }} />
      </div>
    ),
    toExternalHTML: ({ block, contentRef }) => (
      <div style={{ display: "flex", gap: 8, padding: 12, borderRadius: 6, background: "#f1f1ef" }}>
        <span>{block.props.emoji}</span>
        <div ref={contentRef} />
      </div>
    ),
  },
);

export const Mention = createReactInlineContentSpec(
  { type: "mention", propSchema: { userId: { default: "" }, name: { default: "" } }, content: "none" },
  {
    render: ({ inlineContent }) => (
      <span className="folio-mention" data-user={inlineContent.props.userId} style={{ color: "var(--accent-ink)", fontWeight: 500 }}>
        @{inlineContent.props.name}
      </span>
    ),
  },
);

export const PageMention = createReactInlineContentSpec(
  { type: "pageMention", propSchema: { pageId: { default: "" }, title: { default: "" }, kind: { default: "page" } }, content: "none" },
  {
    render: ({ inlineContent }) => {
      const { pageId, title, kind } = inlineContent.props;
      const href = kind === "task" ? `/tasks/${pageId}` : kind === "client" ? `/clients/${pageId}` : `/p/${pageId}`;
      return (
        <a href={href} style={{ textDecoration: "underline", textDecorationColor: "var(--border-strong)", fontWeight: 500 }}>
          ↗ {title || "Untitled"}
        </a>
      );
    },
  },
);

export const DateMention = createReactInlineContentSpec(
  { type: "dateMention", propSchema: { date: { default: "" } }, content: "none" },
  {
    render: ({ inlineContent }) => (
      <span style={{ color: "var(--fg-muted)" }}>@{inlineContent.props.date}</span>
    ),
  },
);

export const schema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    codeBlock: createCodeBlockSpec(codeBlockOptions),
    callout: Callout(),
  },
  inlineContentSpecs: {
    ...defaultInlineContentSpecs,
    mention: Mention,
    pageMention: PageMention,
    dateMention: DateMention,
  },
});

export type FolioEditor = typeof schema.BlockNoteEditor;
export type FolioBlock = typeof schema.Block;
export type FolioPartialBlock = typeof schema.PartialBlock;
