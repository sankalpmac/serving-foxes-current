import { describe, expect, it } from "vitest";

import { findViolations, notifyTargets, strikeMonth, type Period } from "./attendance-rules";

const START = Date.parse("2026-10-29T08:00:00Z");
const at = (min: number) => new Date(START + min * 60000).toISOString();
const shift = (endMin: number | null) => ({ started_at: at(0), ended_at: endMin === null ? null : at(endMin) });
let n = 0;
const p = (status: Period["status"], from: number, to: number | null): Period => ({
  id: `p${++n}`,
  status,
  started_at: at(from),
  ended_at: to === null ? null : at(to),
});
const rules = (v: { rule: string }[]) => v.map((x) => x.rule);

describe("unavailable rule", () => {
  it("5 minutes exactly in one go is fine, 6 minutes is a violation", () => {
    expect(rules(findViolations(shift(null), [p("available", 0, 10), p("unavailable", 10, 15)], START + 20 * 60000))).toEqual([]);
    expect(rules(findViolations(shift(null), [p("available", 0, 10), p("unavailable", 10, 16)], START + 20 * 60000))).toEqual(["unavailable_stretch"]);
  });

  it("an open unavailable stretch counts live", () => {
    expect(rules(findViolations(shift(null), [p("unavailable", 0, null)], START + 6 * 60000))).toEqual(["unavailable_stretch"]);
  });

  it("more than 20 minutes in total, in short stretches, is one violation", () => {
    const periods = [0, 10, 20, 30, 40].flatMap((m) => [p("unavailable", m, m + 4.5), p("available", m + 4.5, m + 10)]);
    expect(rules(findViolations(shift(null), periods, START + 60 * 60000))).toEqual(["unavailable_total"]);
  });
});

describe("break rule", () => {
  it("60 minutes of break is fine, 61 is a violation", () => {
    expect(rules(findViolations(shift(null), [p("break", 0, 30), p("available", 30, 40), p("break", 40, 70)], START + 80 * 60000))).toEqual([]);
    expect(rules(findViolations(shift(null), [p("break", 0, 30), p("available", 30, 40), p("break", 40, 71)], START + 80 * 60000))).toEqual(["break_total"]);
  });
});

describe("available rule", () => {
  it("is only judged once the shift ends", () => {
    expect(rules(findViolations(shift(null), [p("available", 0, null)], START + 60 * 60000))).toEqual([]);
    expect(rules(findViolations(shift(60), [p("available", 0, 60)], START + 61 * 60000))).toEqual(["available_short"]);
  });

  it("7.5 hours of Available in a 9-hour shift is fine", () => {
    const periods = [p("available", 0, 450), p("break", 450, 510), p("available", 510, null)];
    expect(rules(findViolations(shift(null), periods, START + 9 * 60 * 60000))).toEqual([]);
  });

  it("nothing after the 9-hour mark counts", () => {
    const periods = [p("break", 0, 60), p("available", 60, null)];
    // 60 min break + 8h available by the 9h mark; still fine even if checked hours later.
    expect(rules(findViolations(shift(null), periods, START + 20 * 60 * 60000))).toEqual([]);
  });
});

describe("who is told", () => {
  it("1st and 2nd strikes go to HR/Admin only, the 3rd and later to the member", () => {
    expect(notifyTargets("break_total", 1)).toEqual({ member: false, staff: true });
    expect(notifyTargets("unavailable_stretch", 2)).toEqual({ member: false, staff: true });
    expect(notifyTargets("unavailable_total", 3)).toEqual({ member: true, staff: false });
    expect(notifyTargets("break_total", 5)).toEqual({ member: true, staff: false });
  });

  it("short Available time emails the member straight away", () => {
    expect(notifyTargets("available_short", null)).toEqual({ member: true, staff: false });
  });

  it("strikes reset each UK calendar month", () => {
    expect(strikeMonth("2026-10-31T23:30:00Z")).toBe("2026-10");
    expect(strikeMonth("2026-11-01T00:30:00Z")).toBe("2026-11");
    expect(strikeMonth("2026-07-31T23:30:00Z")).toBe("2026-08");
  });
});
