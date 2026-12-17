import { describe, expect, it } from "vitest";
import { analyticsRange, callerCallMetrics, callerFunnel, moveAnalyticsPeriod, periodAttempts, recordedAnalyticsDays } from "./analytics-period";

describe("analytics periods", () => {
  const anchor = new Date(2026, 10, 7, 12);
  it("daily exports use the selected period and deduplicate shared dates", () => {
    const callers = [{ days: { "2026-11-07": 2, "2026-10-31": 9 } }, { days: { "2026-11-07": 1 } }];
    expect(recordedAnalyticsDays(callers, analyticsRange("month", anchor))).toEqual(["2026-11-07"]);
    expect(recordedAnalyticsDays(callers, analyticsRange("all", anchor))).toEqual(["2026-11-07", "2026-10-31"]);
  });
  it("gives a new joiner zero calls even when assigned 121 previously called leads", () => {
    const caller = { statuses: { called: 121 }, called_by_caller: 0, days: {} };
    expect(callerCallMetrics(caller, analyticsRange("month", anchor)))
      .toEqual({ calledLeads: 0, loggedAttempts: 0 });
  });
  it("never falls back to inherited outcomes when recorded caller credit is missing", () => {
    const caller = { statuses: { called: 326 }, days: {} };
    expect(callerCallMetrics(caller, analyticsRange("month", anchor)).calledLeads).toBe(0);
  });
  it("does not inflate 702 called leads with 1497 repeat call attempts", () => {
    expect(callerCallMetrics({ called_by_caller: 702, days: { "2026-11-07": 1497, "2026-10-31": 99 } }, analyticsRange("month", anchor)))
      .toEqual({ calledLeads: 702, loggedAttempts: 1497 });
  });
  it("All time includes the full recorded history without date filtering", () => {
    const range = analyticsRange("all", anchor);
    expect(range.allTime).toBe(true);
    expect(periodAttempts({ "2024-01-01": 12, "2026-11-07": 3, "2027-01-01": 5 }, range)).toBe(20);
    expect(moveAnalyticsPeriod("all", anchor, -1)).toEqual(anchor);
  });
  it("Day includes only the selected date", () => {
    const range = analyticsRange("day", anchor);
    expect([range.startDay, range.endDay, range.days]).toEqual(["2026-11-07", "2026-11-07", 1]);
    expect(periodAttempts({ "2026-11-06": 20, "2026-11-07": 3, "2026-11-08": 10 }, range)).toBe(3);
  });
  it("Week covers Monday through Sunday", () => {
    const range = analyticsRange("week", anchor);
    expect([range.startDay, range.endDay, range.days]).toEqual(["2026-11-02", "2026-11-08", 7]);
    expect(periodAttempts({ "2026-11-01": 20, "2026-11-02": 3, "2026-11-08": 5, "2026-11-09": 10 }, range)).toBe(8);
  });
  it("Month covers the full calendar month", () => {
    expect(analyticsRange("month", anchor)).toMatchObject({ startDay: "2026-11-01", endDay: "2026-11-30", days: 30 });
    expect(analyticsRange("month", new Date(2028, 1, 14))).toMatchObject({ endDay: "2028-02-29", days: 29 });
  });
  it("Navigation moves one selected period", () => {
    expect(analyticsRange("day", moveAnalyticsPeriod("day", anchor, -1)).startDay).toBe("2026-11-06");
    expect(analyticsRange("week", moveAnalyticsPeriod("week", anchor, -1)).startDay).toBe("2026-10-26");
    expect(analyticsRange("month", moveAnalyticsPeriod("month", anchor, -1)).startDay).toBe("2026-10-01");
  });
  it("compares assigned leads only with called leads still assigned, never above 100%", () => {
    const f = callerFunnel({ total: 1419, called_by_caller: 1522, called_still_assigned: 1036, outcomes: { "not interested": 313, callback: 25, "no answer": 1079 }, days: {} }, analyticsRange("month", anchor));
    expect([f.kept, f.keptRate, f.moved, f.connected, f.connectedRate, f.interestedRate]).toEqual([1036, 73, 486, 338, 22, 0]);
  });
});