import { addDays, addMonths, addWeeks, endOfMonth, format, startOfDay, startOfMonth, startOfWeek } from "date-fns";

export type AnalyticsPeriod = "day" | "week" | "month" | "all";
export type AnalyticsRange = { start: string; end: string; startDay: string; endDay: string; label: string; days: number; allTime?: boolean };

export function analyticsRange(period: AnalyticsPeriod, anchor: Date): AnalyticsRange {
  if (period === "all") return { start: "", end: "", startDay: "", endDay: "", label: "All time", days: 0, allTime: true };
  const start = period === "month" ? startOfMonth(anchor) : period === "week" ? startOfWeek(anchor, { weekStartsOn: 1 }) : startOfDay(anchor);
  const end = period === "month" ? addMonths(start, 1) : addDays(start, period === "week" ? 7 : 1);
  const last = addDays(end, -1);
  return {
    start: start.toISOString(), end: end.toISOString(),
    startDay: format(start, "yyyy-MM-dd"), endDay: format(last, "yyyy-MM-dd"),
    label: period === "month" ? format(start, "MMMM yyyy") : period === "day" ? format(start, "d MMM yyyy") : `${format(start, "d MMM")} – ${format(last, "d MMM yyyy")}`,
    days: period === "month" ? endOfMonth(start).getDate() : period === "week" ? 7 : 1,
  };
}

export function moveAnalyticsPeriod(period: AnalyticsPeriod, anchor: Date, direction: number): Date {
  if (period === "all") return anchor;
  return period === "month" ? addMonths(anchor, direction) : period === "week" ? addWeeks(anchor, direction) : addDays(anchor, direction);
}

export function periodAttempts(days: Record<string, number>, range: AnalyticsRange): number {
  return Object.entries(days).reduce((total, [day, count]) => total + (range.allTime || (day >= range.startDay && day <= range.endDay) ? count : 0), 0);
}

export function recordedAnalyticsDays(callers: { days: Record<string, number> }[], range: AnalyticsRange): string[] {
  return [...new Set(callers.flatMap(c => Object.keys(c.days)))]
    .filter(day => range.allTime || (day >= range.startDay && day <= range.endDay)).sort().reverse();
}

// Caller activity must use recorded caller credit, never inherited lead outcomes.
export function callerCallMetrics(caller: { called_by_caller?: number; days: Record<string, number> }, range: AnalyticsRange) {
  return { calledLeads: caller.called_by_caller ?? 0, loggedAttempts: periodAttempts(caller.days, range) };
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : null);

// Assigned is today's snapshot while called is period activity, so only leads still with the caller are compared with assigned.
export function callerFunnel(caller: { total: number; called_by_caller?: number; called_still_assigned?: number; outcomes: Record<string, number>; days: Record<string, number> }, range: AnalyticsRange) {
  const called = callerCallMetrics(caller, range).calledLeads;
  const kept = Math.min(caller.called_still_assigned ?? 0, called, caller.total);
  const interested = caller.outcomes["interested"] ?? 0;
  const connected = interested + (caller.outcomes["not interested"] ?? 0) + (caller.outcomes["callback"] ?? 0);
  return { assigned: caller.total, kept, called, moved: called - kept, connected, interested, keptRate: pct(kept, caller.total), connectedRate: pct(connected, called), interestedRate: pct(interested, connected) };
}
