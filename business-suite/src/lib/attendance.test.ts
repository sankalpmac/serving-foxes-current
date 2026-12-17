import { describe, expect, it } from "vitest";

import { monthKey, monthRange } from "./attendance";

describe("my attendance month", () => {
  it("covers exactly one calendar month", () => {
    const { start, end } = monthRange("2026-10");
    expect(new Date(start).getTime()).toBe(new Date(2026, 9, 1).getTime());
    expect(new Date(end).getTime()).toBe(new Date(2026, 10, 1).getTime());
  });

  it("December runs into January of the next year", () => {
    expect(new Date(monthRange("2026-12").end).getTime()).toBe(new Date(2027, 0, 1).getTime());
    expect(monthKey(new Date(2027, 0, 15))).toBe("2027-01");
  });
});
