// Notion's Markdown into Folio blocks. The editor's own Markdown reader loses code inside lists, single line breaks
// and anything that looks like an HTML tag, so the shape is read here and it's only asked about one piece of text at a time.

type Block = { type: string; props?: Record<string, unknown>; content?: any; children?: Block[] };
export type ParseMd = (md: string) => Promise<any[]>;

// stand-ins the Markdown reader leaves alone, swapped back afterwards
const LT = "", BR = "", START = "";
const KEEP_TAG = /<(?!\/?(?:u|br)\s*\/?>)/gi;
const restore = (v: any): any =>
  typeof v === "string" ? v.replaceAll(START, "").replaceAll(LT, "<").replaceAll(BR, "\n")
  : Array.isArray(v) ? v.map(restore)
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, restore(x)]))
  : v;

async function inline(text: string, parse: ParseMd): Promise<any> {
  const t = text.trim();
  if (!t) return [];
  const guarded = START + t.replace(/<br\s*\/?>/gi, "\n").replace(KEEP_TAG, LT).split(/[ \t]*\n[ \t]*/).join(BR);
  const out = restore((await parse(guarded))[0]?.content ?? []);
  return Array.isArray(out) ? out.filter((x) => x.type !== "text" || x.text !== "") : out;
}

const indentOf = (l: string) => l.replace(/\t/g, "    ").match(/^ */)![0].length;
const FENCE = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)/;
const LIST = /^(\s*)(?:[-*+]|(\d+)[.)])(?:\s+(.*))?$/;
const HEAD = /^\s*(#{1,6})\s+(.*)$/;
const stars = (s: string) => (s.replace(/`[^`]*`/g, "").match(/\*\*/g) ?? []).length;

const LANG: Record<string, string> = { "plain": "text", "plaintext": "text", "js": "javascript", "ts": "typescript", "shell": "bash" };

export async function notionToBlocks(md: string, parse: ParseMd): Promise<Block[]> {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const root: Block[] = [];
  // open list items, outermost first: what's indented past one goes inside it
  let open: { indent: number; block: Block }[] = [];
  const put = (indent: number, b: Block) => {
    while (open.length && open[open.length - 1].indent >= indent) open.pop();
    const parent = open[open.length - 1]?.block;
    (parent ? (parent.children ??= []) : root).push(b);
  };
  const starts = (l: string) => FENCE.test(l) || LIST.test(l) || HEAD.test(l) || /^\s*(>|\||!\[|(?:-{3,}|\*{3,}|_{3,})\s*$)/.test(l);

  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const indent = indentOf(line);

    const fence = FENCE.exec(line);
    if (fence) {
      const code: string[] = [];
      const end = new RegExp(`^\\s*${fence[1][0]}{${fence[1].length},}\\s*$`);
      for (i++; i < lines.length && !end.test(lines[i]); i++) code.push(lines[i].replace(new RegExp(`^[ ]{0,${indent}}`), ""));
      i++;
      const lang = fence[2].toLowerCase();
      put(indent, { type: "codeBlock", props: { language: LANG[lang] ?? (lang || "text") }, content: [{ type: "text", text: code.join("\n"), styles: {} }] });
      continue;
    }

    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { put(indent, { type: "divider" }); i++; continue; }

    const head = HEAD.exec(line);
    if (head) {
      put(indent, { type: "heading", props: { level: Math.min(3, head[1].length) }, content: await inline(head[2], parse) });
      i++; continue;
    }

    const item = LIST.exec(line);
    if (item) {
      let text = item[3] ?? "";
      for (i++; i < lines.length && lines[i].trim() && indentOf(lines[i]) > indent && !starts(lines[i]); i++) text += "\n" + lines[i];
      if (!text.trim()) continue; // Notion leaves empty bullets behind
      const tick = !item[2] && /^\[([ xX])\]\s+/.exec(text);
      if (tick) text = text.slice(tick[0].length);
      const b: Block = { type: tick ? "checkListItem" : item[2] ? "numberedListItem" : "bulletListItem", props: tick ? { checked: tick[1] !== " " } : {}, content: await inline(text, parse), children: [] };
      if (item[2] && item[2] !== "1") b.props = { start: Number(item[2]) };
      put(indent, b);
      open.push({ indent, block: b });
      continue;
    }

    if (/^\s*(\||!\[)/.test(line)) {
      // tables and pictures read fine on their own
      const table = line.trim().startsWith("|");
      const part = [line.trim()];
      for (i++; table && i < lines.length && lines[i].trim().startsWith("|"); i++) part.push(lines[i].trim());
      for (const b of await parse(part.join("\n").replace(KEEP_TAG, LT))) put(indent, restore(b));
      continue;
    }

    if (/^\s*>/.test(line)) {
      const part: string[] = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++) part.push(lines[i].replace(/^\s*>\s?/, "").replace(/^#{1,6}\s+/, ""));
      const text = part.join("\n").trim();
      if (text) put(indent, { type: "quote", content: await inline(text, parse) });
      continue;
    }

    const para: string[] = [];
    for (; i < lines.length && lines[i].trim() && (!para.length || !starts(lines[i])); i++) para.push(lines[i].trim());
    // bold that runs over blank lines is one block in Notion
    for (let hops = 0; stars(para.join("\n")) % 2 && hops < 12; hops++) {
      let j = i;
      while (j < lines.length && !lines[j].trim()) j++;
      if (j >= lines.length || starts(lines[j])) break;
      para.push("");
      for (; j < lines.length && lines[j].trim() && !starts(lines[j]); j++) para.push(lines[j].trim());
      i = j;
    }
    put(indent, { type: "paragraph", content: await inline(para.join("\n"), parse) });
  }
  return root;
}
