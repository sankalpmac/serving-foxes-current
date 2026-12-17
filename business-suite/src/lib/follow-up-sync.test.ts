import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { connectFollowUpCache, isConnectedFollowUpQuery } from './follow-up-sync';

describe('connected follow-up refresh', () => {
  it('refreshes every follow-up view after an existing prospect save invalidates its record', async () => {
    const client = new QueryClient();
    const keys = ['my-leads','member-reminders','reminder-lead','lead-follow-up','member-performance','performance-records','active-followup-summary','member-followup-leads','performance-schedule-prospects','whatsapp-messages','whatsapp-lead-thread'];
    for (const key of [...keys,'hiring-candidates']) client.setQueryData([key,'member-a'], { value: 1 });
    let invalidations = 0;
    const stopCounting = client.getQueryCache().subscribe(event => {
      if (event.type === 'updated' && event.action.type === 'invalidate') invalidations += 1;
    });
    const disconnect = connectFollowUpCache(client);
    await client.invalidateQueries({queryKey:['my-leads']});
    await Promise.resolve();
    for (const key of keys) expect(client.getQueryState([key,'member-a'])?.isInvalidated).toBe(true);
    expect(client.getQueryState(['hiring-candidates','member-a'])?.isInvalidated).toBe(false);
    expect(invalidations).toBe(keys.length);
    disconnect(); stopCounting(); client.clear();
  });
  it('does not refresh prospect work after unrelated changes or after leaving the page', async () => {
    const client = new QueryClient();
    client.setQueryData(['member-reminders'], 1);
    client.setQueryData(['email-templates'], 1);
    const disconnect = connectFollowUpCache(client);
    await client.invalidateQueries({queryKey:['email-templates']});
    expect(client.getQueryState(['member-reminders'])?.isInvalidated).toBe(false);
    disconnect();
    client.setQueryData(['my-leads'], 1);
    await client.invalidateQueries({queryKey:['my-leads']});
    expect(client.getQueryState(['member-reminders'])?.isInvalidated).toBe(false);
    expect(isConnectedFollowUpQuery(['whatsapp-account-settings'])).toBe(false);
    client.clear();
  });
});