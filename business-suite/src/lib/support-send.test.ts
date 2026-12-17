import { describe, expect, it } from 'vitest';
import { assertSupportContactOpen, parseSupportRequest, supportRateAvailable, supportRoleAllowed } from './support-send';

describe('support role access', () => {
  it('allows Admin and Super Admin only', () => {
    expect(supportRoleAllowed(['admin'])).toBe(true);
    expect(supportRoleAllowed(['super_admin'])).toBe(true);
    for (const roles of [[], ['member'], ['senior_consultant'], ['hr_consultant']]) expect(supportRoleAllowed(roles)).toBe(false);
  });
});
describe('support contact preferences', () => {
  it('refuses an opted-out contact', () => { expect(() => assertSupportContactOpen(false)).toThrow('opted out'); });
  it('allows a contact with open preferences', () => { expect(() => assertSupportContactOpen(true)).not.toThrow(); });
});
describe('support rolling-minute rate limit', () => {
  it('allows send 30 but refuses send 31 in one rolling minute', () => {
    const now = 120_000;
    expect(supportRateAvailable(Array(29).fill(now - 1), now)).toBe(true);
    expect(supportRateAvailable(Array(30).fill(now - 1), now)).toBe(false);
  });
  it('expires attempts at precisely 60 seconds', () => {
    expect(supportRateAvailable(Array(30).fill(60_000), 119_999)).toBe(false);
    expect(supportRateAvailable(Array(30).fill(60_000), 120_000)).toBe(true);
  });
});
describe('support request contract', () => {
  const contact_id = '11111111-1111-4111-8111-111111111111';
  it('defaults to sending and accepts the templates action', () => {
    expect(parseSupportRequest({ contact_id, channel: 'whatsapp', body: 'Hello' }).action).toBe('send');
    expect(parseSupportRequest({ action: 'templates', contact_id })).toEqual({ action: 'templates', contact_id });
  });
  it('rejects non-supported channels and invalid contact ids', () => {
    expect(() => parseSupportRequest({ contact_id, channel: 'sms', body: 'Hello' })).toThrow();
    expect(() => parseSupportRequest({ contact_id: 'bad', channel: 'email', body: 'Hello' })).toThrow();
  });
});