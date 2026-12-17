import { describe, expect, it } from 'vitest';
import { assistantActionRequest } from './assistant-follow-up-actions';

describe('Assistant follow-up actions', () => {
  it('attaches a live list to an explicit follow-up search', () => {
    expect(assistantActionRequest('Show follow-ups', { intent: 'unknown', mine: true })).toEqual({ intent: 'all', mine: true });
  });
  it('keeps the requested due period and selected member', () => {
    expect(assistantActionRequest('Follow-ups due today', { intent: 'today', callerId: 'member-1' })).toEqual({ intent: 'today', callerId: 'member-1' });
  });
  it('does not attach prospect actions to Learning answers', () => {
    expect(assistantActionRequest('Tell me about YouLend', { intent: 'search', search: 'YouLend' })).toBeNull();
  });
  it('keeps summaries separate from actionable lists', () => {
    expect(assistantActionRequest('Follow-up summary', { intent: 'summary' })).toBeNull();
  });
});