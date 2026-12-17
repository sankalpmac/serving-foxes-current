import { describe, expect, it } from 'vitest';
import { canAddLeads } from './roles';
import { emptyWarmFlowLead, warmFlowLeadSchema } from './warm-flow';

describe('Warm Flow lead creation', () => {
  it('allows only Admin to add leads', () => {
    expect(canAddLeads('admin')).toBe(true);
    for (const role of ['member', 'hr_consultant', 'senior_consultant'] as const) expect(canAddLeads(role)).toBe(false);
  });
  it('requires a company, contact name and phone so the lead appears in Warm Flow', () => {
    expect(warmFlowLeadSchema.safeParse(emptyWarmFlowLead).success).toBe(false);
    const input = { ...emptyWarmFlowLead, company_name: 'Example Ltd', full_name: 'Example Contact', phone: '+44 7700 900123' };
    expect(warmFlowLeadSchema.parse(input).company_name).toBe('Example Ltd');
    expect(warmFlowLeadSchema.safeParse({ ...input, phone: '' }).success).toBe(false);
  });
  it('accepts optional details without inventing website verification', () => {
    const input = { ...emptyWarmFlowLead, company_name: 'Example Ltd', full_name: 'Example Contact', phone: '+44 7700 900123' };
    expect(warmFlowLeadSchema.parse(input).company_number).toBe('');
    expect(warmFlowLeadSchema.safeParse({ ...input, website: 'javascript:alert(1)' }).success).toBe(false);
  });
});