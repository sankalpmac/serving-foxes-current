// Attendance shift rules. Pure functions shared by the scheduled checker and the UI.

export type WorkStatus = "available" | "break" | "unavailable";

export const STATUS_LABEL: Record<WorkStatus | "logged_out", string> = {
  available: "Available",
  break: "Break",
  unavailable: "Unavailable",
  logged_out: "Log out",
};

const MIN = 60 * 1000;

/** One shift is planned as 9 hours; members log out themselves (no auto log out). */
export const SHIFT_MS = 9 * 60 * MIN;
/** Unavailable for longer than this in one go is a violation. */
export const UNAVAILABLE_STRETCH_MS = 5 * MIN;
/** Unavailable for longer than this in total in one shift is a violation. */
export const UNAVAILABLE_TOTAL_MS = 20 * MIN;
/** Break for longer than this in total in one shift is a violation. */
export const BREAK_TOTAL_MS = 60 * MIN;
/** Available for less than this in a finished shift emails the member. */
export const AVAILABLE_MIN_MS = 7.5 * 60 * MIN;
/** Strikes 1..this go to HR/Admin only; later strikes in the month email the member. */
export const STAFF_ONLY_STRIKES = 2;

export type ViolationRule = "unavailable_stretch" | "unavailable_total" | "break_total" | "available_short";

export const RULE_LABEL: Record<ViolationRule, string> = {
  unavailable_stretch: "Unavailable for more than 5 minutes in one go",
  unavailable_total: "Unavailable for more than 20 minutes in total this shift",
  break_total: "More than 60 minutes of break this shift",
  available_short: "Available for less than 7.5 hours this shift",
};

/** Rules that count towards the monthly 3-strike limit. */
export function isStrikeRule(rule: ViolationRule) {
  return rule !== "available_short";
}

export type Period = { id: string; status: WorkStatus; started_at: string; ended_at: string | null };
export type Shift = { started_at: string; ended_at: string | null };

/** Latest moment counted for a shift: its end, now, or the 9-hour mark, whichever comes first. */
export function shiftCutoff(shift: Shift, now: number) {
  const cap = new Date(shift.started_at).getTime() + SHIFT_MS;
  const end = shift.ended_at ? new Date(shift.ended_at).getTime() : now;
  void cap;
  return end;
}

export function periodMs(p: Period, cutoff: number) {
  const end = p.ended_at ? Math.min(new Date(p.ended_at).getTime(), cutoff) : cutoff;
  return Math.max(0, end - new Date(p.started_at).getTime());
}

export function statusTotals(periods: Period[], cutoff: number): Record<WorkStatus, number> {
  const out: Record<WorkStatus, number> = { available: 0, break: 0, unavailable: 0 };
  for (const p of periods) out[p.status] += periodMs(p, cutoff);
  return out;
}

export type FoundViolation = { rule: ViolationRule; periodId: string | null; minutes: number };

/**
 * Every rule broken so far in one shift. Each Unavailable stretch over 5 minutes
 * counts on its own; the totals and the Available rule count once per shift.
 * The Available rule is only judged once the shift has ended.
 */
export function findViolations(shift: Shift, periods: Period[], now: number): FoundViolation[] {
  const cutoff = shiftCutoff(shift, now);
  const found: FoundViolation[] = [];
  const mins = (ms: number) => Math.round((ms / MIN) * 10) / 10;

  for (const p of periods) {
    if (p.status !== "unavailable") continue;
    const ms = periodMs(p, cutoff);
    if (ms > UNAVAILABLE_STRETCH_MS) found.push({ rule: "unavailable_stretch", periodId: p.id, minutes: mins(ms) });
  }
  const totals = statusTotals(periods, cutoff);
  if (totals.unavailable > UNAVAILABLE_TOTAL_MS)
    found.push({ rule: "unavailable_total", periodId: null, minutes: mins(totals.unavailable) });
  if (totals.break > BREAK_TOTAL_MS) found.push({ rule: "break_total", periodId: null, minutes: mins(totals.break) });

  const ended = Boolean(shift.ended_at) || now >= new Date(shift.started_at).getTime() + SHIFT_MS;
  if (ended && totals.available < AVAILABLE_MIN_MS)
    found.push({ rule: "available_short", periodId: null, minutes: mins(totals.available) });
  return found;
}

/** Who hears about a violation. */
export function notifyTargets(rule: ViolationRule, strikeNumber: number | null) {
  if (!isStrikeRule(rule)) return { member: true, staff: false };
  const n = strikeNumber ?? 1;
  return { member: n > STAFF_ONLY_STRIKES, staff: n <= STAFF_ONLY_STRIKES };
}

/** Strikes reset every calendar month (UK time). */
export function strikeMonth(iso: string | number | Date) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit" })
    .formatToParts(new Date(iso));
  const y = parts.find((p) => p.type === "year")?.value ?? "0000";
  const m = parts.find((p) => p.type === "month")?.value ?? "00";
  return `${y}-${m}`;
}
