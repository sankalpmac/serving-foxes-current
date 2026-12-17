import { describe, expect, it } from 'vitest';
import { GROWTH_ACKNOWLEDGED_DESTINATION, GROWTH_SCHEME_SECONDS, GROWTH_SHIFT_HOURS, canAcknowledgeGrowth, growthSecondsRemaining, isGrowthWeek, isGrowthShiftWindow } from './growth-scheme';

describe('Growth Guarantee acknowledgement timing', () => {
  it('limits a briefing to the first nine hours of its shift', () => {
    const start = '2026-11-24T08:00:00Z';
    expect(GROWTH_SHIFT_HOURS).toBe(9);
    expect(isGrowthShiftWindow(start, Date.parse('2026-11-24T07:59:59Z'))).toBe(false);
    expect(isGrowthShiftWindow(start, Date.parse(start))).toBe(true);
    expect(isGrowthShiftWindow(start, Date.parse('2026-11-24T16:59:59.999Z'))).toBe(true);
    expect(isGrowthShiftWindow(start, Date.parse('2026-11-24T17:00:00Z'))).toBe(false);
    expect(isGrowthShiftWindow(start, Date.parse('2026-11-24T18:00:00Z'))).toBe(false);
  });
  it('does not show without a valid shift start', () => {
    expect(isGrowthShiftWindow(undefined, Date.parse('2026-11-24T08:00:00Z'))).toBe(false);
    expect(isGrowthShiftWindow('invalid', Date.parse('2026-11-24T08:00:00Z'))).toBe(false);
  });
  it('runs for one week only, 24–30 November', () => {
    expect(isGrowthWeek(Date.parse('2026-11-23T23:59:59Z'))).toBe(false);
    expect(isGrowthWeek(Date.parse('2026-11-24T00:00:00Z'))).toBe(true);
    expect(isGrowthWeek(Date.parse('2026-11-30T23:59:59Z'))).toBe(true);
    expect(isGrowthWeek(Date.parse('2026-12-01T00:00:00Z'))).toBe(false);
  });
  it('takes every acknowledged user to Dashboard', () => { expect(GROWTH_ACKNOWLEDGED_DESTINATION).toBe('/dashboard'); });
  it('requires exactly five minutes', () => { expect(GROWTH_SCHEME_SECONDS).toBe(300); });
  it('does not permit acknowledgement before five minutes', () => {
    expect(canAcknowledgeGrowth(growthSecondsRemaining(300, 299999))).toBe(false);
    expect(growthSecondsRemaining(300, 299999)).toBe(1);
  });
  it('unlocks after five minutes without auto-acknowledging', () => {
    expect(growthSecondsRemaining(300, 300000)).toBe(0);
    expect(canAcknowledgeGrowth(growthSecondsRemaining(300, 300000))).toBe(true);
  });
  it('resumes the remaining server duration after refresh', () => {
    expect(growthSecondsRemaining(120, 60000)).toBe(60);
    expect(canAcknowledgeGrowth(growthSecondsRemaining(120, 119000))).toBe(false);
  });
});