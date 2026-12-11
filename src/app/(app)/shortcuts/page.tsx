import { Keyboard } from "lucide-react";
import { PageShell } from "@/components/shell/PageShell";

export const metadata = { title: "Shortcuts" };

type Row = [keys: string[][], what: string];
const GROUPS: { title: string; rows: Row[] }[] = [
  { title: "Anywhere", rows: [
    [[["Ctrl", "K"], ["Ctrl", "P"]], "Quick find: jump to any task, client, page or person"],
    [[["Alt"]], "Show a key on every sidebar option, then press that key to open it"],
    [[["Alt", "N"]], "New task"],
    [[["?"]], "Open this page"],
    [[["Ctrl", "Z"]], "Undo your last change (when you're not typing)"],
    [[["Esc"]], "Close a dialog, menu or image viewer"],
  ] },
  { title: "Writing an entry", rows: [
    [[["Ctrl", "Enter"]], "Post the entry (or save your edit)"],
    [[["Ctrl", "V"]], "Paste a screenshot or image straight into the entry"],
    [[["/"]], "Block menu: heading, checklist, code, quote, table…"],
  ] },
  { title: "Text formatting (entries and pages)", rows: [
    [[["Ctrl", "B"]], "Bold"],
    [[["Ctrl", "I"]], "Italic"],
    [[["Ctrl", "U"]], "Underline"],
    [[["Ctrl", "Shift", "S"]], "Strikethrough"],
    [[["Ctrl", "E"]], "Inline code"],
    [[["Ctrl", "Z"]], "Undo"],
    [[["Ctrl", "Shift", "Z"], ["Ctrl", "Y"]], "Redo"],
    [[["Tab"]], "Indent a list item"],
    [[["Shift", "Tab"]], "Outdent a list item"],
  ] },
  { title: "Markdown while typing", rows: [
    [[["#", "Space"]], "Heading 1 (## for 2, ### for 3)"],
    [[["-", "Space"]], "Bullet list"],
    [[["1.", "Space"]], "Numbered list"],
    [[["[ ]", "Space"]], "Checklist"],
    [[[">", "Space"]], "Quote"],
    [[["```"]], "Code block"],
  ] },
  { title: "Lists, pickers and comments", rows: [
    [[["↑"], ["↓"]], "Move through quick find, pickers and @mention suggestions"],
    [[["Enter"]], "Pick the highlighted item / send a comment"],
    [[["Shift", "Enter"]], "New line in a comment"],
    [[["@"]], "Mention someone in a comment"],
    [[["←"], ["→"]], "Previous / next image in the image viewer"],
  ] },
];

function Keys({ combos }: { combos: string[][] }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {combos.map((c, i) => (
        <span key={i} className="flex items-center gap-1">
          {i > 0 && <span className="mr-1 text-xs text-faint">or</span>}
          {c.map((k, j) => (
            <span key={j} className="flex items-center gap-1">
              {j > 0 && <span className="text-xs text-faint">+</span>}
              <kbd className="min-w-[26px] rounded-md border border-line bg-subtle px-1.5 py-0.5 text-center font-mono text-[12px] shadow-[0_1px_0_var(--border)]">{k}</kbd>
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}

export default function Shortcuts() {
  return (
    <PageShell narrow title="Keyboard shortcuts" icon={<Keyboard size={28} />} subtitle="On a Mac, use ⌘ where it says Ctrl. Press ? anywhere (outside a text box) to come back here.">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        {GROUPS.map((g) => (
          <section key={g.title}>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{g.title}</h2>
            <div className="card divide-y divide-[var(--border)]">
              {g.rows.map(([k, what]) => (
                <div key={what} className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm">
                  <span>{what}</span>
                  <Keys combos={k} />
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </PageShell>
  );
}
