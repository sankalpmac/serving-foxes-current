import { describe, expect, it } from 'vitest';
import { smsAgreementTime } from './sms-consent-time';

describe('SMS customer agreement timing', () => {
  it('preserves the entered customer agreement time in UTC', () => {
    expect(smsAgreementTime('2026-11-25T03:09')).toBe('2026-11-25T03:09:00.000Z');
  });
  it('accounts for London summer time', () => {
    expect(smsAgreementTime('2026-07-25T10:30')).toBe('2026-07-25T09:30:00.000Z');
  });
  it('does not invent a time when none was supplied', () => {
    expect(smsAgreementTime('')).toBeNull();
    expect(smsAgreementTime('invalid')).toBeNull();
  });
});