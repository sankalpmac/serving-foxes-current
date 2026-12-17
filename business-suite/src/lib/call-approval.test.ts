import { describe, expect, it } from 'vitest';
import { callApprovalRequired } from './call-approval';
describe('independent call approval', () => {
  it('permits twelve calls but stops after thirteen', () => {
    expect(callApprovalRequired(12)).toBe(false);
    expect(callApprovalRequired(13)).toBe(true);
  });
  it('requires another approval after an approved extra call', () => {
    expect(callApprovalRequired(13,14)).toBe(false);
    expect(callApprovalRequired(14,14)).toBe(true);
  });
});