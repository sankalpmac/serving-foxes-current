import { describe, expect, it } from 'vitest';
import { canDeployWarmFlow, warmFlowSelection } from './warm-flow';

describe('Warm Flow deployment', () => {
  it('allows Admin to select and deploy', () => {
    expect(canDeployWarmFlow('admin')).toBe(true);
    expect(warmFlowSelection('admin', ['a', 'b', 'a'])).toEqual(['a', 'b']);
  });
  it.each(['member', 'senior_consultant', 'hr_consultant'] as const)('rejects deployment for %s', role => {
    expect(canDeployWarmFlow(role)).toBe(false);
    expect(() => warmFlowSelection(role, ['a'])).toThrow('Only Admin');
  });
});