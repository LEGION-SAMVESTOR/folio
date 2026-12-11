// How check-ins are worded and grouped. Shared with the browser, so the editor can show a live preview.
// Text can hold {placeholders}; a part in [[double brackets]] disappears when every placeholder inside it is empty.

export type GroupBy = "client" | "person" | "status" | "none";
export type CheckinFormatDef = {
  daily: {
    title: string; line: string; groupBy: GroupBy;
    /** Show a client's heading even when it has nothing that day. */
    emptyClients: boolean;
    /** Heading for work that isn't for a client. */
    extra: string;
  };
  person: { title: string; heading: string; line: string };
  weekly: { title: string; days: number; doneHeading: string; doneLine: string; pendingHeading: string; pendingLine: string };
  /** What to write for a status instead of its name, by status id. */
  say: Record<string, string>;
};

/** Reads exactly like the team's old sheet. */
export const DEFAULT_FORMAT: CheckinFormatDef = {
  daily: { title: "Checkins [{date}]", line: "{task} - {update}", groupBy: "client", emptyClients: true, extra: "Additional tasks" },
  person: { title: "", heading: "{name}:", line: ">{task} - {client}" },
  weekly: { title: "Weekly Checkins [{from} - {date}]", days: 7, doneHeading: "Task Completed/Done", doneLine: "{task} - {status}", pendingHeading: "Task Pending/Paused", pendingLine: "{task}[[ - {note}]][[ [{done}]]]" },
  say: {},
};

const text = (v: unknown, fallback: string, max = 200) => (typeof v === "string" ? v.replace(/[\r\n]+/g, " ").slice(0, max) : fallback);

/** Anything missing or odd falls back to the built-in format. */
export function cleanFormat(v: unknown): CheckinFormatDef {
  const f = (v && typeof v === "object" ? v : {}) as Partial<CheckinFormatDef>;
  const D = DEFAULT_FORMAT, d = (f.daily ?? {}) as Partial<CheckinFormatDef["daily"]>, p = (f.person ?? {}) as Partial<CheckinFormatDef["person"]>, w = (f.weekly ?? {}) as Partial<CheckinFormatDef["weekly"]>;
  const say: Record<string, string> = {};
  for (const [k, s] of Object.entries(f.say ?? {})) if (typeof s === "string" && s.trim()) say[k] = text(s.trim(), "", 60);
  const line = (x: unknown, fb: string) => text(x, fb).includes("{task}") ? text(x, fb) : fb; // a line without the task would say nothing
  return {
    daily: {
      title: text(d.title, D.daily.title), line: line(d.line, D.daily.line), emptyClients: d.emptyClients ?? D.daily.emptyClients, extra: text(d.extra, D.daily.extra) || D.daily.extra,
      groupBy: (["client", "person", "status", "none"] as const).find((g) => g === d.groupBy) ?? D.daily.groupBy,
    },
    person: { title: text(p.title, D.person.title), heading: text(p.heading, D.person.heading), line: line(p.line, D.person.line) },
    weekly: {
      title: text(w.title, D.weekly.title), days: Math.min(31, Math.max(1, Math.round(Number(w.days) || D.weekly.days))),
      doneHeading: text(w.doneHeading, D.weekly.doneHeading), doneLine: line(w.doneLine, D.weekly.doneLine),
      pendingHeading: text(w.pendingHeading, D.weekly.pendingHeading), pendingLine: line(w.pendingLine, D.weekly.pendingLine),
    },
    say,
  };
}

/** Fills in {placeholders}. Unknown ones are left as typed, so a typo is easy to spot. */
export function fill(template: string, values: Record<string, string>): string {
  const put = (s: string) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? values[k] : m));
  // [[ … ]] may itself end in a single bracket ("[[ [{done}]]]"), so the closing pair is the last two of a run
  return put(template.replace(/\[\[((?:(?!\]\]).)*\]?)\]\]/g, (_m, inner: string) => {
    const keys = [...inner.matchAll(/\{(\w+)\}/g)].map((x) => x[1]);
    return keys.length && keys.every((k) => k in values && !values[k]) ? "" : inner;
  }));
}
