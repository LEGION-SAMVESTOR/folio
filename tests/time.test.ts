import { describe, expect, it } from "vitest";
import { addDays, addMonths, dayKey, dayRange, isValidDay, minutesLabel, monthDays, parseDuration, startOfDay } from "@/lib/time";

const IST = "Asia/Kolkata";

describe("day boundaries in IST", () => {
  it("an entry at 00:30 IST belongs to that IST day, not the UTC day before", () => {
    const ms = Date.parse("2026-12-09T19:00:00Z"); // 00:30 IST on 10 Dec
    expect(dayKey(ms, IST)).toBe("2026-12-10");
  });
  it("an entry at 23:59 IST stays on that day", () => {
    expect(dayKey(Date.parse("2026-12-10T18:29:00Z"), IST)).toBe("2026-12-10");
    expect(dayKey(Date.parse("2026-12-10T18:30:00Z"), IST)).toBe("2026-12-11");
  });
  it("dayRange covers exactly 24h from IST midnight", () => {
    const [from, to] = dayRange("2026-12-10", IST);
    expect(new Date(from).toISOString()).toBe("2026-12-09T18:30:00.000Z");
    expect(to - from).toBe(86400000);
    expect(startOfDay("2026-12-10", IST)).toBe(from);
  });
  it("date arithmetic", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(monthDays("2028-02")).toHaveLength(29);
    expect(isValidDay("2026-02-30")).toBe(false);
    expect(isValidDay("2026-12-10")).toBe(true);
  });
});

describe("time spent", () => {
  it.each([
    ["45", 45], ["45m", 45], ["1h", 60], ["1h 30m", 90], ["1.5h", 90], ["2h15", 135], ["1:30", 90], ["", null], ["abc", null],
  ])("parses %j", (s, m) => expect(parseDuration(s)).toBe(m));
  it("labels", () => {
    expect(minutesLabel(45)).toBe("45m");
    expect(minutesLabel(90)).toBe("1h 30m");
    expect(minutesLabel(120)).toBe("2h");
  });
});
