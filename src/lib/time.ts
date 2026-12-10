// Pure date helpers, safe on server and client. All "days" are calendar days in the office timezone.

const dtfCache = new Map<string, Intl.DateTimeFormat>();
function parts(ms: number, tz: string) {
  let f = dtfCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    });
    dtfCache.set(tz, f);
  }
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(new Date(ms))) if (p.type !== "literal") o[p.type] = Number(p.value);
  return o as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM-DD of a timestamp in tz */
export function dayKey(ms: number, tz: string): string {
  const p = parts(ms, tz);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** offset (ms) of tz at instant ms: local - utc */
function offsetAt(ms: number, tz: string) {
  const p = parts(ms, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/** UTC ms of local midnight for YYYY-MM-DD in tz */
export function startOfDay(day: string, tz: string): number {
  const [y, m, d] = day.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d);
  let t = guess - offsetAt(guess, tz);
  t = guess - offsetAt(t, tz); // second pass handles DST edges
  return t;
}

/** [start, end) UTC ms bounds for a local calendar day */
export function dayRange(day: string, tz: string): [number, number] {
  return [startOfDay(day, tz), startOfDay(addDays(day, 1), tz)];
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function isValidDay(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

export function todayKey(tz: string) {
  return dayKey(Date.now(), tz);
}

export function weekday(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Today" / "Yesterday" / "Wed, 3 Dec 2026" */
export function dayLabel(day: string, tz: string, withWeekday = true): string {
  const t = todayKey(tz);
  if (day === t) return "Today";
  if (day === addDays(t, -1)) return "Yesterday";
  if (day === addDays(t, 1)) return "Tomorrow";
  const [y, m, d] = day.split("-").map(Number);
  return `${withWeekday ? DAYS[weekday(day)] + ", " : ""}${d} ${MONTHS[m - 1]} ${y}`;
}

export function longDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${DAYS[weekday(day)]}, ${d} ${MONTHS[m - 1]} ${y}`;
}

export function shortDate(day: string): string {
  const [, m, d] = day.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

export function timeOfDay(ms: number, tz: string): string {
  const p = parts(ms, tz);
  const h = p.hour % 12 || 12;
  return `${h}:${pad(p.minute)} ${p.hour < 12 ? "AM" : "PM"}`;
}

export function dateTime(ms: number, tz: string): string {
  return `${dayLabel(dayKey(ms, tz), tz, false)}, ${timeOfDay(ms, tz)}`;
}

export function relative(ms: number, tz: string): string {
  const diff = Date.now() - ms;
  if (diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000 && dayKey(ms, tz) === todayKey(tz)) return `${Math.floor(diff / 3_600_000)}h ago`;
  return dateTime(ms, tz);
}

export function minutesLabel(min: number | null | undefined): string {
  if (!min) return "";
  const h = Math.floor(min / 60), m = min % 60;
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

/** "1h 30m", "90", "1.5h", "45m" → minutes */
export function parseDuration(s: string): number | null {
  const t = s.trim().toLowerCase();
  if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t);
  const clock = t.match(/^(\d+):(\d{1,2})$/); // 1:30
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  let total = 0, matched = false;
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(hours|hour|hrs|hr|h|minutes|mins|min|m)?/g)) {
    if (!m[1]) continue;
    const unit = m[2] ?? (matched ? "m" : null); // "2h15": a bare number after hours means minutes
    if (!unit) return null;
    matched = true;
    total += unit.startsWith("h") ? Number(m[1]) * 60 : Number(m[1]);
  }
  return matched ? Math.round(total) : null;
}

export function monthDays(month: string): string[] {
  // month = YYYY-MM
  const [y, m] = month.split("-").map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${y}-${pad(m)}-${pad(i + 1)}`);
}

export function monthLabel(month: string) {
  const [y, m] = month.split("-").map(Number);
  return `${["January","February","March","April","May","June","July","August","September","October","November","December"][m - 1]} ${y}`;
}

export function addMonths(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}`;
}
