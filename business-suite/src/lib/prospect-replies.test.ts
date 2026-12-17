import { describe, expect, it } from 'vitest';
import { groupProspectReplies, isCustomerEmailReply, replyPreview, type ProspectReply } from './prospect-replies';

const reply = (overrides: Partial<ProspectReply>): ProspectReply => ({
  id: 'reply-1',
  leadId: 'lead-1',
  channel: 'email',
  body: 'Please send the details.',
  at: '2026-12-06T20:00:00Z',
  from: 'customer@example.com',
  subject: null,
  leadName: 'Alex',
  company: 'Example Ltd',
  ...overrides,
});

describe('prospect replies', () => {
  it('keeps every channel together under one prospect, newest first', () => {
    const groups = groupProspectReplies([
      reply({ id: 'old', channel: 'email', at: '2026-12-05T10:00:00Z' }),
      reply({ id: 'new', channel: 'whatsapp', at: '2026-12-06T10:00:00Z' }),
      reply({ id: 'other', leadId: 'lead-2', leadName: 'Sam', channel: 'sms', at: '2026-12-04T10:00:00Z' }),
    ]);

    expect(groups.map(group => group.leadId)).toEqual(['lead-1', 'lead-2']);
    expect(groups[0]?.replies.map(item => item.id)).toEqual(['new', 'old']);
  });

  it('excludes bounces, automatic responses and negative replies from the member reply inbox', () => {
    expect(isCustomerEmailReply(null)).toBe(true);
    expect(isCustomerEmailReply('positive')).toBe(true);
    expect(isCustomerEmailReply('amber')).toBe(true);
    expect(isCustomerEmailReply('bounce')).toBe(false);
    expect(isCustomerEmailReply('ignore')).toBe(false);
    expect(isCustomerEmailReply('negative')).toBe(false);
  });

  it('shows a concise preview without losing an empty reply', () => {
    expect(replyPreview('  Hello\n\nthere  ')).toBe('Hello there');
    expect(replyPreview('')).toBe('Reply received without message text.');
    expect(replyPreview('abcdef', 3)).toBe('abc…');
  });
});
