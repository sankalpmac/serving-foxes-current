import { describe, it, expect } from 'vitest';
import { canEmailContact, canUseSupport, canUseSupportContacts } from './support-portal';
describe('support portal rules', () => {
  it('admin and senior consultants open support; members and HR do not', () => { expect(canUseSupport('admin')).toBe(true); expect(canUseSupport('senior_consultant')).toBe(true); expect(canUseSupport('member')).toBe(false); expect(canUseSupport('hr_consultant')).toBe(false); });
  it('support contacts stay admin only', () => { expect(canUseSupportContacts('admin')).toBe(true); expect(canUseSupportContacts('senior_consultant')).toBe(false); });
  it('email only when assigned to me', () => {
    expect(canEmailContact({ email: 'a@b.co', email_assigned_to: 'u1' }, 'u1')).toBe(true);
    expect(canEmailContact({ email: 'a@b.co', email_assigned_to: 'u2' }, 'u1')).toBe(false);
    expect(canEmailContact({ email: 'a@b.co', email_assigned_to: null }, 'u1')).toBe(false);
  });
});
