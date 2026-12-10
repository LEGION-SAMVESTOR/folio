import { describe, expect, it } from "vitest";
import { checkFormula, evaluateFormula } from "@/lib/formula";

const props: Record<string, unknown> = { Price: 250, Qty: 4, Done: true, Status: "In progress", Name: "Acme", Due: new Date("2026-12-20T00:00:00"), Tags: ["a", "b"] };
const ev = (src: string) => evaluateFormula(src, (n) => props[n] ?? null);

describe("formula engine", () => {
  it("arithmetic and precedence", () => {
    expect(ev('prop("Price") * prop("Qty")')).toBe(1000);
    expect(ev("2 + 3 * 4")).toBe(14);
    expect(ev("(2 + 3) * 4")).toBe(20);
    expect(ev("2 ^ 3 ^ 2")).toBe(512);
    expect(ev("10 / 4")).toBe(2.5);
    expect(ev("1 / 0")).toBeNull();
    expect(ev("0.1 + 0.2")).toBe(0.3);
  });
  it("logic, comparison and ternary", () => {
    expect(ev('if(prop("Done"), "✅", "⏳")')).toBe("✅");
    expect(ev('prop("Status") == "In progress" ? 1 : 0')).toBe(1);
    expect(ev('prop("Qty") > 3 and not prop("Done")')).toBe(false);
    expect(ev('prop("Qty") >= 4 || false')).toBe(true);
  });
  it("text functions", () => {
    expect(ev('concat(prop("Name"), " Ltd")')).toBe("Acme Ltd");
    expect(ev('prop("Name") + " #" + prop("Qty")')).toBe("Acme #4");
    expect(ev('upper(prop("Name"))')).toBe("ACME");
    expect(ev('length(prop("Tags"))')).toBe(2);
    expect(ev('contains(prop("Tags"), "b")')).toBe(true);
    expect(ev('join(prop("Tags"), "|")')).toBe("a|b");
  });
  it("dates", () => {
    expect(ev('dateBetween(prop("Due"), parseDate("2026-12-10T00:00:00"), "days")')).toBe(10);
    expect(ev('formatDate(dateAdd(prop("Due"), 1, "months"), "DD MMM YYYY")')).toBe("20 Jan 2027");
    expect(ev('year(prop("Due"))')).toBe(2026);
  });
  it("reports syntax errors with a helpful message", () => {
    expect(checkFormula('prop("Price" *')).toMatch(/ended early|Expected/);
    expect(checkFormula('prop("Price" 2')).toMatch(/Expected/);
    expect(checkFormula("Price * 2")).toMatch(/prop\("Price"\)/);
    expect(checkFormula("nosuch(1)")).toBeNull(); // unknown functions fail at run time
    expect(() => ev("nosuch(1)")).toThrow(/Unknown function/);
    expect(checkFormula('"unclosed')).toMatch(/Unclosed/);
  });
});
