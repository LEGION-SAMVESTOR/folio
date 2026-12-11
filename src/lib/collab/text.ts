import * as Y from "yjs";
import { FRAGMENT } from "./constants";

const BLOCKS = ["paragraph", "heading", "bulletListItem", "numberedListItem", "checkListItem", "codeBlock", "blockContainer"];

export function fragmentText(doc: Y.Doc): string {
  const out: string[] = [];
  const walk = (n: Y.XmlElement | Y.XmlText | Y.XmlFragment) => {
    if (n instanceof Y.XmlText) {
      // not toString(): that writes formatting as tags, and code such as <h1> would go with them
      for (const d of n.toDelta()) if (typeof d.insert === "string") out.push(d.insert);
      return;
    }
    for (const c of (n as Y.XmlElement).toArray()) walk(c as any);
    if (n instanceof Y.XmlElement && (BLOCKS.includes(n.nodeName) || n.nodeName === "hardBreak")) out.push("\n");
  };
  walk(doc.getXmlFragment(FRAGMENT));
  return out.join("").replace(/\n{3,}/g, "\n\n").trim();
}

/** Address of the first picture in a document. */
export function firstImage(doc: Y.Doc): string | null {
  const find = (n: Y.XmlFragment | Y.XmlElement): string | null => {
    if (n instanceof Y.XmlElement && n.nodeName === "image") {
      const url = String(n.getAttribute("url") ?? "");
      if (/^(\/api\/files\/|https?:\/\/)/.test(url)) return url;
    }
    for (const c of n.toArray()) {
      const hit = c instanceof Y.XmlElement ? find(c) : null;
      if (hit) return hit;
    }
    return null;
  };
  return find(doc.getXmlFragment(FRAGMENT));
}
