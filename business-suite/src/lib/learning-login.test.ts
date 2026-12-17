import { describe, expect, it } from 'vitest';
import { loginLearningProduct, loginReadingRemaining } from './learning-login';

describe('daily after-login product reading', () => {
  it('starts tomorrow, 26 November 2026, not today', () => {
    expect(loginLearningProduct('2026-11-25')).toBeNull();
    expect(loginLearningProduct('2026-11-26')?.id).toBe('youlend');
  });
  it('shows exactly one provider, alternating funding and payments', () => {
    expect(loginLearningProduct('2026-11-27')?.id).toBe('teya');
    expect(loginLearningProduct('2026-11-28')?.id).toBe('capify');
  });
  it('never includes Energy while paused', () => {
    for (let day = 0; day < 100; day++) {
      const date = new Date(Date.UTC(2026, 10, 26 + day)).toISOString().slice(0, 10);
      expect(loginLearningProduct(date)?.section).not.toBe('Energy');
    }
  });
  it('requires all 45 seconds before continuing', () => {
    expect(loginReadingRemaining(0)).toBe(45);
    expect(loginReadingRemaining(44999)).toBe(1);
    expect(loginReadingRemaining(45000)).toBe(0);
  });
});