import { DateTime } from 'luxon';

export type FollowUpBucket = "overdue" | "today" | "upcoming" | "none";

/** Shared calendar boundaries; opt-in zone preserves existing viewer-local callers. */
export function followUpDayBounds(now: Date, zone: string) {
  const day = DateTime.fromJSDate(now, { zone }).startOf('day');
  return { today: day.toMillis(), tomorrow: day.plus({ days: 1 }).toMillis(), afterTomorrow: day.plus({ days: 2 }).toMillis(), weekEnd: day.plus({ days: 8 }).toMillis() };
}

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** Bucket a follow-up time relative to `now`, using the viewer's local day. */
export function followUpBucket(at: string | Date | null | undefined, now: Date = new Date(), zone?: string): FollowUpBucket {
  if (!at) return "none";
  const t = new Date(at).getTime();
  if (Number.isNaN(t)) return "none";
  const bounds = zone ? followUpDayBounds(now, zone) : null;
  const dayStart = bounds?.today ?? startOfDay(now).getTime();
  const dayEnd = bounds?.tomorrow ?? dayStart + 24 * 60 * 60 * 1000;
  if (t < dayStart) return "overdue";
  if (t < dayEnd) return "today";
  return "upcoming";
}

/** Keep each follow-up group contiguous, with the earliest scheduled leads first. */
export function sortFollowUps<T extends { follow_up_at?: string | null }>(leads: readonly T[], now = new Date()): T[] {
  const rank: Record<FollowUpBucket, number> = { overdue: 0, today: 1, upcoming: 2, none: 3 };
  return [...leads].sort((a, b) => {
    const group = rank[followUpBucket(a.follow_up_at, now)] - rank[followUpBucket(b.follow_up_at, now)];
    if (group) return group;
    const aTime = a.follow_up_at ? new Date(a.follow_up_at).getTime() : 0;
    const bTime = b.follow_up_at ? new Date(b.follow_up_at).getTime() : 0;
    return (Number.isFinite(aTime) ? aTime : 0) - (Number.isFinite(bTime) ? bTime : 0);
  });
}

export const QUICK_PICKS = [
  { key: "tomorrow", label: "Tomorrow", days: 1 },
  { key: "3d", label: "In 3 days", days: 3 },
  { key: "week", label: "Next week", days: 7 },
] as const;

/** Quick pick date: N days ahead at 10:00 local time. */
export function quickPickDate(days: number, now: Date = new Date()): Date {
  const d = startOfDay(now);
  d.setDate(d.getDate() + days);
  d.setHours(10, 0, 0, 0);
  return d;
}

/** Value for <input type="datetime-local"> */
export function toLocalInput(d: Date | string | null | undefined): string {
  if (!d) return "";
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}`;
}

export function formatFollowUp(at: string | Date): string {
  return new Date(at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export const BUCKET_LABEL: Record<FollowUpBucket, string> = {
  overdue: "Overdue",
  today: "Due today",
  upcoming: "Upcoming",
  none: "No date set",
};

export const BUCKET_CLASS: Record<FollowUpBucket, string> = {
  overdue: "bg-destructive text-destructive-foreground",
  today: "bg-warning text-warning-foreground",
  upcoming: "bg-secondary text-secondary-foreground",
  none: "bg-muted text-muted-foreground",
};

/** Interested and Callback outcomes must always come with a call-back date. */
export function needsCallbackDate(outcome: string | null | undefined): boolean {
  return outcome === "interested" || outcome === "callback";
}

export const CLOSED_CONVERSATION_OUTCOMES = ['won','not_interested','declined','no','conversation_closed'];

export function conversationClosed(outcome: string | null | undefined): boolean {
  return CLOSED_CONVERSATION_OUTCOMES.includes((outcome ?? '').trim().toLowerCase().replaceAll(' ', '_'));
}

/** Read-only Assistant eligibility; operational follow-up and sending rules are unchanged. */
export function activeFollowUpProspect(lead: { last_call_outcome: string | null; contact_stopped_at: string | null; parser_archived_at: string | null; follow_up_attempts: number | null }) {
  return !lead.contact_stopped_at && !lead.parser_archived_at && !conversationClosed(lead.last_call_outcome) && (lead.follow_up_attempts ?? 0) < 13;
}

export function followUpRemainsActive(_attempts: number, previousOutcome: string | null, nextOutcome: string | null): boolean {
  return Boolean(previousOutcome || nextOutcome) && !conversationClosed(nextOutcome);
}

/** A lead with a follow-up date stays with its member until the follow-up is done (the database enforces this too). */
export function isAssignmentLocked(lead: { assigned_to?: string | null; follow_up_at?: string | null }): boolean {
  return Boolean(lead.assigned_to) && Boolean(lead.follow_up_at);
}
