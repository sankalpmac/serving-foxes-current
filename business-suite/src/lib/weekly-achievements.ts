import { DateTime } from 'luxon';

export const DAILY_ACHIEVEMENT_TARGETS = { interested: 5, confirmed: 3, onboarding: 1 } as const;
export const MAX_ACHIEVEMENT_DAYS = 28;
export type AchievementDay = { day: string; recorded: boolean; confirmed_full: boolean; confirmed_progress?: number; interested?: number; confirmed?: number; onboarding?: number };

export function achievementDates(from: string, to: string): string[] {
  const start = DateTime.fromISO(from, { zone: 'Europe/London' });
  const end = DateTime.fromISO(to, { zone: 'Europe/London' });
  const days = end.diff(start, 'days').days + 1;
  if (!start.isValid || !end.isValid || days < 1 || days > MAX_ACHIEVEMENT_DAYS) return [];
  return Array.from({length:days},(_,index)=>start.plus({days:index}).toISODate() ?? '');
}

export function achievementWeeks(days: AchievementDay[]) {
  // Use consecutive seven-day bands from the chosen date, so 28 days is always four bands.
  return Array.from({length:Math.ceil(days.length/7)},(_,index)=>days.slice(index*7,index*7+7));
}

export function confirmedAchievementFull(count: number) { return count >= DAILY_ACHIEVEMENT_TARGETS.confirmed; }