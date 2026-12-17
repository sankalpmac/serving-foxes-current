import { describe, expect, it } from 'vitest';
import { ASSISTANT_PAGE_SIZE, assistantBucket, assistantRange, assistantPriority, matchAssistantIntent, overdueDays } from './follow-up-assistant';
import { activeFollowUpProspect, followUpDayBounds } from './followups';

const now = new Date('2026-12-07T12:00:00Z');
describe('Assistant London calendar', () => {
  it('keeps each date in exactly one bucket, with passed times today separate', () => {
    expect(assistantBucket('2026-12-06T23:59:00Z', now)).toBe('overdue');
    expect(assistantBucket('2026-12-07T09:00:00Z', now)).toBe('today-passed');
    expect(assistantBucket('2026-12-07T15:00:00Z', now)).toBe('today-later');
    expect(assistantBucket('2026-12-08T00:00:00Z', now)).toBe('tomorrow');
    expect(assistantBucket('2026-12-14T23:59:00Z', now)).toBe('week');
    expect(assistantBucket('2026-12-15T00:00:00Z', now)).toBe('later');
  });
  it('uses London rather than the browser timezone in summer', () => {
    expect(assistantBucket('2026-07-06T23:30:00Z', new Date('2026-07-07T10:00:00Z'))).toBe('today-passed');
  });
  it('counts calendar days overdue across the 23-hour spring DST day', () => {
    expect(overdueDays('2026-03-28T23:30:00Z', new Date('2026-03-30T00:10:00Z'))).toBe(2);
    const bounds = followUpDayBounds(new Date('2026-03-29T12:00:00Z'), 'Europe/London');
    expect(bounds.tomorrow - bounds.today).toBe(23 * 60 * 60 * 1000);
  });
  it('counts calendar days across the 25-hour autumn day', () => {
    expect(overdueDays('2026-10-24T09:00:00Z', new Date('2026-10-26T10:00:00Z'))).toBe(2);
    const bounds = followUpDayBounds(new Date('2026-10-25T12:00:00Z'), 'Europe/London');
    expect(bounds.tomorrow - bounds.today).toBe(25 * 60 * 60 * 1000);
  });
  it('never reports future or today times as days overdue', () => {
    expect(overdueDays('2026-12-07T01:00:00Z', now)).toBe(0);
    expect(overdueDays('2026-12-10T01:00:00Z', now)).toBe(0);
  });
  it('includes tomorrow through day seven in next seven days', () => {
    expect(assistantRange('week', now)).toEqual({ from: Date.parse('2026-12-08T00:00:00Z'), before: Date.parse('2026-12-15T00:00:00Z') });
  });
  it('limits answers to 50 rows', () => expect(ASSISTANT_PAGE_SIZE).toBe(50));
});
describe('Assistant intent matching', () => {
  it.each([['Who is overdue?','overdue'],['Due today','today'],['Tomorrow','tomorrow'],['Next 7 days','week'],['Most urgent (Interested/Callback)','urgent'],['My follow-ups','mine'],['Summary','summary']])('%s', (text, intent) => expect(matchAssistantIntent(text).intent).toBe(intent));
  it('only supports unassigned for managers', () => {
    expect(matchAssistantIntent('Unassigned follow-ups').intent).toBe('unknown');
    expect(matchAssistantIntent('Unassigned follow-ups', true).intent).toBe('unassigned');
  });
  it('preserves my scope on date queries', () => expect(matchAssistantIntent('my overdue follow-ups')).toEqual({ intent: 'overdue', mine: true }));
  it('matches caller names only for managers', () => {
    const callers = [{ id: 'danish', name: 'Danish Rashid' }];
    expect(matchAssistantIntent('Danish Rashid due today', true, callers)).toEqual({ intent: 'today', callerId: 'danish' });
    expect(matchAssistantIntent('Danish Rashid', false, callers)).toEqual({ intent: 'search', search: 'danish rashid' });
  });
  it('uses explicit literal company searches', () => expect(matchAssistantIntent('Find Olympus Projects')).toEqual({ intent: 'search', search: 'olympus projects' }));
  it('matches a bare company name', () => expect(matchAssistantIntent('The Olympus Projects')).toEqual({ intent: 'search', search: 'the olympus projects' }));
  it('rejects unrelated questions without an AI call', () => expect(matchAssistantIntent('What is the weather?').intent).toBe('unknown'));
});
describe('Active prospects and priorities', () => {
  const lead = { last_call_outcome: 'interested', contact_stopped_at: null, parser_archived_at: null, follow_up_attempts: 0 };
  it('excludes opted-out contacts', () => expect(activeFollowUpProspect({ ...lead, contact_stopped_at: now.toISOString() })).toBe(false));
  it('excludes parser archives', () => expect(activeFollowUpProspect({ ...lead, parser_archived_at: now.toISOString() })).toBe(false));
  it.each(['won','not interested','not_interested','conversation_closed','conversation closed','declined','no',' WON ',' Not Interested '])('excludes closed outcome %s', outcome => expect(activeFollowUpProspect({ ...lead, last_call_outcome: outcome })).toBe(false));
  it.each(['interested','callback','busy','call_back','no answer','voicemail','left voicemail','wrong number','',null])('retains nonclosed outcome %s', outcome => expect(activeFollowUpProspect({ ...lead, last_call_outcome: outcome })).toBe(true));
  it.each([13,14,20])('excludes %i attempts at or above the cap', attempts => expect(activeFollowUpProspect({ ...lead, follow_up_attempts: attempts })).toBe(false));
  it('retains 12 attempts before the cap', () => expect(activeFollowUpProspect({ ...lead, follow_up_attempts: 12 })).toBe(true));
  it('treats a missing attempt count as zero', () => expect(activeFollowUpProspect({ ...lead, follow_up_attempts: null })).toBe(true));
  it('flags Interested and Callback as high priority', () => {
    expect(assistantPriority('interested')).toBe('High priority');
    expect(assistantPriority('callback')).toBe('High priority');
  });
  it.each(['no answer','voicemail','left voicemail','wrong number','busy','',null])('shows %s without an extra flag', outcome => expect(assistantPriority(outcome)).toBeNull());
});