// Loaded by server.ts (plain Node), NOT bundled by Next: BlockNote's React-based schema can't
// load inside Next's React Server Components layer. Next code reaches these helpers via bn().
import * as Y from "yjs";
import { ServerBlockNoteEditor } from "@blocknote/server-util";
import { getDocument } from "@blocknote/server-util/dom";
import { schema } from "../components/editor/schema";
import { firstImage, fragmentText } from "./collab/text";
import { FRAGMENT } from "./collab/constants";

// One document for the whole process: BlockNote refuses a second one, so making it per call meant only the first conversion worked.
let dom: unknown;
const editor = () => ServerBlockNoteEditor.create({ schema }, (dom ??= getDocument()) as any);

export const blockNoteHelpers = {
  blocksToState(blocks: any[]): Uint8Array {
    return Y.encodeStateAsUpdate(editor().blocksToYDoc(blocks, FRAGMENT));
  },
  stateToBlocks(state: Uint8Array): any[] {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, state);
    return editor().yDocToBlocks(doc, FRAGMENT);
  },
  stateInfo(state: Uint8Array): { text: string; image: string | null } {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, state);
    return { text: fragmentText(doc), image: firstImage(doc) };
  },
  async toMarkdown(blocks: any[]): Promise<string> {
    return editor().blocksToMarkdownLossy(blocks);
  },
  async toHTML(blocks: any[]): Promise<string> {
    return editor().blocksToFullHTML(blocks);
  },
  async markdownToBlocks(md: string): Promise<any[]> {
    return editor().tryParseMarkdownToBlocks(md);
  },
  async htmlToBlocks(html: string): Promise<any[]> {
    return editor().tryParseHTMLToBlocks(html);
  },
};

(globalThis as any).__folioBN = blockNoteHelpers;
