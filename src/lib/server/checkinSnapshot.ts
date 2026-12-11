// The latest check-ins in plain text, kept outside the app so they survive the server going down:
// browsers save a copy (see CheckinBackup + public/offline.html) and the server writes text files to data/checkins-latest.
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, TIMEZONE } from "../config";
import { now } from "../db";
import { todayKey } from "../time";
import { generateCheckin } from "./checkins";
import { allTeams, enabledTeams } from "./workconf";

export type CheckinSnapshot = {
  savedAt: number;
  day: string;
  teams: { team: string; name: string; daily: string; person: string; weekly: string }[];
};

export function checkinSnapshot(): CheckinSnapshot {
  const day = todayKey(TIMEZONE);
  return {
    savedAt: now(),
    day,
    teams: enabledTeams().map((team) => ({
      team: team.replace(/[^A-Za-z0-9_-]/g, "-"),
      name: allTeams().find((t) => t.id === team)?.name ?? team,
      daily: generateCheckin(team, day, "daily"),
      person: generateCheckin(team, day, "person"),
      weekly: generateCheckin(team, day, "weekly"),
    })),
  };
}

export const SNAPSHOT_DIR = path.join(/*turbopackIgnore: true*/ DATA_DIR, "checkins-latest");

/** data/checkins-latest/SD-daily.txt, SD-by-person.txt, SD-weekly.txt, plus a day folder kept for 14 days. */
export function writeSnapshotFiles(s = checkinSnapshot()) {
  const dayDir = path.join(SNAPSHOT_DIR, s.day);
  fs.mkdirSync(dayDir, { recursive: true });
  const stamp = new Date(s.savedAt).toLocaleString("en-IN", { timeZone: TIMEZONE });
  for (const t of s.teams) {
    for (const [name, text] of [["daily", t.daily], ["by-person", t.person], ["weekly", t.weekly]] as const) {
      const body = `${text}\n\n— saved ${stamp}\n`;
      fs.writeFileSync(path.join(SNAPSHOT_DIR, `${t.team}-${name}.txt`), body);
      fs.writeFileSync(path.join(dayDir, `${t.team}-${name}.txt`), body);
    }
  }
  // keep two weeks of day folders
  for (const d of fs.readdirSync(SNAPSHOT_DIR)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d < shiftDay(s.day, -14)) fs.rmSync(path.join(SNAPSHOT_DIR, d), { recursive: true, force: true });
  }
}
function shiftDay(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
