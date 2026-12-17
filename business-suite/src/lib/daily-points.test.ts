import { describe, expect, it } from 'vitest';
import { DEFAULT_DAILY_POINTS, canEditDailyPoints, canReadDailyPoints, validDailyNotes } from './daily-points';

describe('daily emoji points', () => {
  it('starts both daily scores at three', () => {
    expect(DEFAULT_DAILY_POINTS.unicorn_points).toBe(3);
    expect(DEFAULT_DAILY_POINTS.popcorn_points).toBe(3);
  });
  it('stores exactly three notes per side', () => {
    expect(DEFAULT_DAILY_POINTS.unicorn_notes).toHaveLength(3);
    expect(DEFAULT_DAILY_POINTS.popcorn_notes).toHaveLength(3);
    expect(validDailyNotes(['one','two','three'])).toBe(true);
    expect(validDailyNotes(['one','two'])).toBe(false);
    expect(validDailyNotes(['one','two','three','four'])).toBe(false);
    expect(validDailyNotes(['x'.repeat(281),'',''])).toBe(false);
  });
  it('allows Admin, HR and Team Leader edits but not members', () => {
    expect(canEditDailyPoints('admin')).toBe(true);
    expect(canEditDailyPoints('hr_consultant')).toBe(true);
    expect(canEditDailyPoints('senior_consultant')).toBe(true);
    expect(canEditDailyPoints('member')).toBe(false);
  });
  it('keeps member reads limited to their own points', () => {
    expect(canReadDailyPoints('member', 'a', 'a')).toBe(true);
    expect(canReadDailyPoints('member', 'a', 'b')).toBe(false);
    expect(canReadDailyPoints('hr_consultant', 'a', 'b')).toBe(true);
    expect(canReadDailyPoints('senior_consultant', 'a', 'b')).toBe(true);
  });
});