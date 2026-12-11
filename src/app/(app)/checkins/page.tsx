import { ClipboardCheck } from "lucide-react";
import { requireMe } from "@/lib/server/session";
import { all } from "@/lib/db";
import { PageShell } from "@/components/shell/PageShell";
import { addDays, isValidDay, todayKey, weekday } from "@/lib/time";
import { TIMEZONE } from "@/lib/config";
import { TEAMS, type Team } from "@/lib/workcfg";
import { enabledTeams } from "@/lib/server/workconf";
import { archiveDays, conversionsFor, generateCheckin, latestArchive, type ArchiveRow } from "@/lib/server/checkins";
import { cookies } from "next/headers";
import { listTasks } from "@/lib/server/queries";
import { reviewConfig, reviewPeople } from "@/lib/server/review";
import { CheckinsView, type ConversionTrend } from "./CheckinsView";

export const metadata = { title: "Check-ins" };

export default async function CheckinsPage({ searchParams }: { searchParams: Promise<{ team?: string; day?: string; tab?: string; done?: string }> }) {
  const me = await requireMe();
  const sp = await searchParams;
  const today = todayKey(TIMEZONE);
  const teams = enabledTeams();
  const pick = (t: unknown) => teams.find((x) => x === t);
  const team: Team = pick(sp.team) ?? pick(me.team) ?? teams[0];
  const day = sp.day && isValidDay(sp.day) && sp.day <= today ? sp.day : today;

  // people who prefer the sheet get it straight away (remembered when they pick a layout)
  // an unknown tab (an old link, or a format that no longer exists) opens the normal one
  const saved = (await cookies()).get("folio-checkin-tab")?.value;
  const tab = sp.tab ? (["daily", "person", "weekly", "sheet"].includes(sp.tab) ? sp.tab : "daily") : saved === "sheet" ? "sheet" : "daily";
  const showDone = sp.done === "1";
  const sheet = tab === "sheet" ? listTasks({ scope: "all", userId: me.id, kind: "work", team, includeDone: showDone }).sort((a, b) => a.number - b.number) : null;

  const formats = {
    daily: generateCheckin(team, day, "daily"),
    person: generateCheckin(team, day, "person"),
    weekly: generateCheckin(team, day, "weekly"),
  };
  const versions = all<ArchiveRow>("SELECT * FROM checkin_archives WHERE team = ? AND day = ? ORDER BY version DESC", team, day);
  const history = archiveDays(team, 120);
  const conversions = conversionsFor(day).map(({ client, ...r }) => ({ ...r, client_label: client.code || client.name }));

  // last 30 days of conversion numbers per product, for the trend lines
  const since = addDays(day, -29);
  const rows = all<{ product: string; client_id: string | null; platform: string; day: string; new_pct: number | null }>(
    "SELECT product, client_id, platform, day, new_pct FROM conversions WHERE day >= ? AND day <= ? ORDER BY day", since, day);
  const trends = new Map<string, ConversionTrend>();
  for (const r of rows) {
    const k = `${r.client_id ?? ""}|${r.product}|${r.platform}`;
    if (!trends.has(k)) trends.set(k, { key: k, product: r.product, client_id: r.client_id, platform: r.platform, points: [] });
    if (r.new_pct != null) trends.get(k)!.points.push({ day: r.day, v: r.new_pct });
  }
  const templates = all<{ id: string; team: string | null; client_id: string; title: string; kind: string; assignees: string; weekdays: string; active: number; last_day: string | null; created_by: string | null }>(
    "SELECT * FROM daily_templates ORDER BY active DESC, team, title");

  return (
    <PageShell title="Check-ins" icon={<ClipboardCheck size={28} />}
      subtitle="Written for you from the task list. Change a task and the check-in follows.">
      <CheckinsView
        team={team} day={day} today={today} isMonday={weekday(day) === 1}
        tab={tab} sheet={sheet} showDone={showDone}
        review={reviewConfig()} people={day === today ? reviewPeople(day) : null}
        formats={formats} versions={versions} latest={latestArchive(team, day) ?? null}
        history={history} conversions={conversions} trends={[...trends.values()]} templates={templates}
        teams={TEAMS.filter((t) => teams.includes(t.id)).map((t) => ({ id: t.id, name: t.name }))}
      />
    </PageShell>
  );
}
