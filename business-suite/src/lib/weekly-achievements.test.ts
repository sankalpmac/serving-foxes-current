import { describe, expect, it } from 'vitest';
import { achievementDates, achievementWeeks, confirmedAchievementFull, DAILY_ACHIEVEMENT_TARGETS } from './weekly-achievements';
describe('weekly achievements',()=>{
  it('requires five interested per day',()=>expect(DAILY_ACHIEVEMENT_TARGETS.interested).toBe(5));
  it('fills the bar at three confirmed per day',()=>{expect(DAILY_ACHIEVEMENT_TARGETS.confirmed).toBe(3);expect(confirmedAchievementFull(2)).toBe(false);expect(confirmedAchievementFull(3)).toBe(true);});
  it('requires one onboarding per day',()=>expect(DAILY_ACHIEVEMENT_TARGETS.onboarding).toBe(1));
  it('allows exactly four weeks and rejects a fifth',()=>{expect(achievementDates('2026-11-01','2026-11-28')).toHaveLength(28);expect(achievementDates('2026-11-01','2026-11-29')).toEqual([]);});
  it('keeps four weekly bands even when starting midweek',()=>{const days=achievementDates('2026-11-25','2026-12-22').map(day=>({day,recorded:true,confirmed_full:false}));const weeks=achievementWeeks(days);expect(weeks).toHaveLength(4);expect(weeks.map(week=>week.length)).toEqual([7,7,7,7]);expect(weeks[3]?.[6]?.day).toBe('2026-12-22');});
  it('supports one day and rejects reversed or invalid dates',()=>{expect(achievementDates('2026-11-25','2026-11-25')).toEqual(['2026-11-25']);expect(achievementDates('2026-11-26','2026-11-25')).toEqual([]);expect(achievementDates('invalid','2026-11-25')).toEqual([]);});
  it('counts calendar days across UK daylight saving',()=>expect(achievementDates('2027-03-22','2027-04-18')).toHaveLength(28));
});