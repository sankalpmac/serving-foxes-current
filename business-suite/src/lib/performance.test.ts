import { describe, expect, it } from "vitest";

import { dailyTargetProgress, targetStreak } from "./performance";

describe("daily interested target", () => {
  it("10 interested meets a target of 10", () => {
    expect(dailyTargetProgress(10, 10)).toEqual({ met: true, remaining: 0, percent: 100 });
  });
  it("7 of 10 leaves 3 to go", () => {
    expect(dailyTargetProgress(7, 10)).toMatchObject({ met: false, remaining: 3, percent: 70 });
  });
  it("streak counts consecutive days hitting the target", () => {
    const now = new Date(2026, 9, 5, 12);
    const days = { "2026-10-05": 10, "2026-10-04": 12, "2026-10-03": 4 };
    expect(targetStreak(days, 10, now)).toBe(2);
  });
});
