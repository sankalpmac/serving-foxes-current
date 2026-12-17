import { describe, expect, it } from 'vitest';
import { MONTHLY_DEAL_TARGET, MONTHLY_FUNDING_TARGET, canEditMonthlyResults } from './monthly-results';
describe('monthly results', () => {
  it('targets six closed deals', () => expect(MONTHLY_DEAL_TARGET).toBe(6));
  it('targets £250,000 approved funding', () => expect(MONTHLY_FUNDING_TARGET).toBe(250000));
  it('only Admin edits figures and targets', () => expect(['admin','senior_consultant','hr_consultant','member'].map(canEditMonthlyResults)).toEqual([true,false,false,false]));
});