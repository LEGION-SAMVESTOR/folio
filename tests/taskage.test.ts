import { describe, expect, it } from "vitest";
import { taskAge } from "../src/lib/taskage";
import { checkPassword, hashPassword, loginIdProblem, passwordProblem, tempPassword } from "../src/lib/password";

const at = Date.parse("2026-12-11T10:00:00+05:30");
const ago = (d: number) => at - d * 86_400_000;
const age = (status: string, d: number, kind = "open") => taskAge({ status, status_changed_at: ago(d), created_at: 0 }, kind, "Asia/Kolkata", at);

describe("task age", () => {
  it("is hidden for closed tasks and tasks changed today", () => {
    expect(age("done", 40, "done")).toBeNull();
    expect(age("in_progress", 0)).toBeNull();
  });
  it("counts calendar days, not 24-hour blocks", () => {
    const late = Date.parse("2026-12-10T23:50:00+05:30");
    expect(taskAge({ status: "hold", status_changed_at: late, created_at: 0 }, "open", "Asia/Kolkata", Date.parse("2026-12-11T00:10:00+05:30"))?.days).toBe(1);
  });
  it("turns amber then red, later for waiting statuses", () => {
    expect(age("in_progress", 6)?.level).toBe("fresh");
    expect(age("in_progress", 7)?.level).toBe("amber");
    expect(age("in_progress", 14)?.level).toBe("red");
    expect(age("hold", 13)?.level).toBe("fresh");
    expect(age("hold", 29)?.level).toBe("amber");
    expect(age("hold", 34)).toEqual({ days: 34, level: "red" });
  });
});

describe("passwords", () => {
  it("accepts the right one only, with a different salt each time", () => {
    const h = hashPassword("correct horse");
    expect(h).not.toContain("correct");
    expect(h).not.toBe(hashPassword("correct horse"));
    expect(checkPassword("correct horse", h)).toBe(true);
    expect(checkPassword("Correct horse", h)).toBe(false);
    expect(checkPassword("", null)).toBe(false);
    expect(checkPassword("x", "garbage")).toBe(false);
  });
  it("checks ids and password rules", () => {
    expect(loginIdProblem("anil.k")).toBeNull();
    expect(loginIdProblem("a b")).toBeTruthy();
    expect(loginIdProblem("a")).toBeTruthy();
    expect(passwordProblem("short")).toBeTruthy();
    expect(passwordProblem("dilpreet1", "dilpreet1")).toBeTruthy();
    expect(passwordProblem(tempPassword())).toBeNull();
  });
});
