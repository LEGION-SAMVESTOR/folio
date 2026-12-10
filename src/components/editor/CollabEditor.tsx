"use client";
import "@blocknote/core/fonts/inter.css";
import "@blocknote/mantine/style.css";
import { useEffect, useMemo, useState } from "react";
import * as Y from "yjs";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { IndexeddbPersistence } from "y-indexeddb";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/mantine";
import { CollaborationExtension } from "@blocknote/core/yjs";
import { syntaxHighlighter } from "@blocknote/code-block";
import { schema, type FolioPartialBlock } from "./schema";
import { FRAGMENT } from "@/lib/collab/constants";
import { useSession } from "../session";
import { EditorMenus, uploadFile } from "./EditorMenus";
import { useIsDark } from "./useIsDark";
import { AvatarStack } from "../ui";

export type Presence = { name: string; color: string; id: string }[];

function collabUrl() {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${location.host}/collab`;
}

type Props = {
  docName: string; editable: boolean; placeholder?: string; onPresence?: (p: Presence) => void;
  onReady?: (api: { replaceAll: (blocks: FolioPartialBlock[]) => void; getMarkdown: () => Promise<string>; getHTML: () => Promise<string> }) => void;
  className?: string; restoreBlocks?: FolioPartialBlock[] | null;
};

export function CollabEditor(props: Props) {
  const { docName } = props;
  const [conn, setConn] = useState<{ doc: Y.Doc; provider: HocuspocusProvider; status: string; synced: boolean; readOnly: boolean } | null>(null);

  useEffect(() => {
    const doc = new Y.Doc();
    const provider = new HocuspocusProvider({ url: collabUrl(), name: docName, document: doc });
    const idb = new IndexeddbPersistence(`folio:${docName}`, doc);
    let state = { doc, provider, status: "connecting", synced: false, readOnly: false };
    const push = (p: Partial<typeof state>) => { state = { ...state, ...p }; setConn(state); };
    push({});
    const onStatus = ({ status }: { status: string }) => push({ status });
    const onSynced = () => push({ synced: true, status: "connected" });
    const onAuth = () => push({ readOnly: provider.authorizedScope === "readonly" });
    provider.on("status", onStatus);
    provider.on("synced", onSynced);
    provider.on("authenticated", onAuth);
    idb.on("synced", () => push({ synced: true }));
    const t = setTimeout(() => push({ synced: true }), 2500); // offline: show cached copy
    return () => {
      clearTimeout(t);
      provider.off("status", onStatus);
      provider.off("synced", onSynced);
      provider.off("authenticated", onAuth);
      provider.destroy();
      idb.destroy();
      doc.destroy();
      setConn(null);
    };
  }, [docName]);

  if (!conn) return <div className="h-24" />;
  return <CollabInner key={conn.doc.guid} {...props} doc={conn.doc} provider={conn.provider} status={conn.status} synced={conn.synced} readOnlyServer={conn.readOnly} />;
}

function CollabInner({
  docName, editable, placeholder, onPresence, onReady, className, restoreBlocks, doc, provider, status, synced, readOnlyServer,
}: Props & { doc: Y.Doc; provider: HocuspocusProvider; status: string; synced: boolean; readOnlyServer: boolean }) {
  const { me } = useSession();
  void docName;

  useEffect(() => {
    const aw = provider.awareness;
    if (!aw || !onPresence) return;
    const update = () => {
      const seen = new Map<string, { name: string; color: string; id: string }>();
      aw.getStates().forEach((s: any) => { if (s.user?.id) seen.set(s.user.id, s.user); });
      onPresence([...seen.values()]);
    };
    aw.on("change", update);
    update();
    return () => aw.off("change", update);
  }, [provider, onPresence]);

  const editor = useCreateBlockNote({
    schema,
    uploadFile,
    placeholders: { default: placeholder ?? "Type '/' for commands, '@' to mention", emptyDocument: placeholder ?? "Start writing, or type '/' for blocks" },
    extensions: [
      CollaborationExtension({
        fragment: doc.getXmlFragment(FRAGMENT),
        provider: provider as any,
        user: { name: me.name, color: me.color, id: me.id } as any,
        showCursorLabels: "activity",
      }),
      syntaxHighlighter,
    ],
  }, [doc, provider]);

  useEffect(() => {
    onReady?.({
      replaceAll: (blocks) => editor.replaceBlocks(editor.document, blocks as any),
      getMarkdown: () => Promise.resolve(editor.blocksToMarkdownLossy(editor.document)),
      getHTML: () => Promise.resolve(editor.blocksToFullHTML(editor.document)),
    });
  }, [editor, onReady]);

  useEffect(() => {
    if (restoreBlocks && synced) editor.replaceBlocks(editor.document, restoreBlocks as any);
  }, [restoreBlocks, synced, editor]);

  const dark = useIsDark();
  const canEdit = editable && !readOnlyServer;

  return (
    <div className={className}>
      {status !== "connected" && synced && (
        <div className="no-print mb-2 inline-flex items-center gap-1.5 rounded bg-subtle px-2 py-0.5 text-xs text-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-[#d9730d]" />
          {status === "connecting" ? "Connecting…" : "Offline — changes are kept on this device and sync when the server is back"}
        </div>
      )}
      <div style={{ opacity: synced ? 1 : 0, transition: "opacity 120ms" }}>
        <BlockNoteView editor={editor} editable={canEdit} theme={dark ? "dark" : "light"} slashMenu={false} formattingToolbar={true}>
          <EditorMenus editor={editor} />
        </BlockNoteView>
      </div>
    </div>
  );
}

export function PresenceBar({ presence, selfId }: { presence: Presence; selfId: string }) {
  const others = presence.filter((p) => p.id !== selfId);
  if (!others.length) return null;
  return (
    <span className="flex items-center gap-2 text-xs text-muted" title={others.map((o) => o.name).join(", ") + " here now"}>
      <AvatarStack users={others.map((o) => ({ name: o.name, color: o.color, avatar: null }))} size={22} />
      <span className="max-sm:hidden">{others.length === 1 ? `${others[0].name} is here` : `${others.length} others here`}</span>
    </span>
  );
}
