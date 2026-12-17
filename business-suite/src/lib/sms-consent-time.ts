import { DateTime } from 'luxon';

export function smsAgreementTime(value: string): string | null {
  if (!value) return null;
  const time = DateTime.fromISO(value, { zone: 'Europe/London' });
  return time.isValid ? time.toUTC().toISO() : null;
}