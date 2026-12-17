import { describe, expect, it, vi } from 'vitest';
vi.mock('@tanstack/react-start', () => ({ createServerFn: () => {
  const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
  return builder;
} }));
vi.mock('@/integrations/supabase/auth-middleware', () => ({ requireSupabaseAuth: {} }));
import { readFollowUpAssistant, readAssistantCallers } from './follow-up-assistant.functions';
import { assistantDb, own, other, reminder } from './assistant-test-fixtures';

type Handler = (args: { data: object; context: { userId: string; supabase: unknown } }) => Promise<{ counts?: Record<string, number>; rows?: unknown[] }>;
const run = readFollowUpAssistant as unknown as Handler;
describe('Assistant canonical private follow-ups', () => {
  for (const role of ['member','hr_consultant','senior_consultant']) {
    it(`${role} reads only their own canonical reminders`, async () => {
      const db = assistantDb(role);
      await run({ data: { intent: 'all' }, context: { userId: own, supabase: db.client } });
      expect(db.rpcCalls).toEqual([{ name: 'member_follow_up_reminders', args: { p_member: own, p_bucket: 'all', p_channel: 'all', p_page: 0 } }]);
    });
    it(`${role} rejects another member before any data RPC`, async () => {
      const db = assistantDb(role);
      await expect(run({ data: { intent: 'all', callerId: other }, context: { userId: own, supabase: db.client } })).rejects.toThrow('Only your own');
      expect(db.rpcCalls).toEqual([]);
    });
  }
  it('Admin may select one member', async () => {
    const db = assistantDb('admin');
    await run({ data: { intent: 'all', callerId: other }, context: { userId: own, supabase: db.client } });
    expect(db.rpcCalls[0]?.args['p_member']).toBe(other);
  });
  it('summary deduplicates four channels into one prospect', async () => {
    const db = assistantDb('member', [reminder('one','call_script'), reminder('one','sms')]);
    const result = await run({ data: { intent: 'summary' }, context: { userId: own, supabase: db.client } });
    expect(result.counts?.['today']).toBe(1);
  });
  it('keeps a prospect due today when an earlier channel is overdue', async () => {
    const old = reminder('one','email');
    old.due_at = '2020-01-01T10:00:00Z';
    const db = assistantDb('member', [old, reminder('one','sms')]);
    const result = await run({ data: { intent: 'summary' }, context: { userId: own, supabase: db.client } });
    expect(result.counts?.['today']).toBe(1);
    expect(result.counts?.['overdue']).toBe(1);
  });
  it('rejects pending accounts before reading reminders', async () => {
    const db = assistantDb('member', [], 'pending');
    await expect(run({ data: { intent: 'all' }, context: { userId: own, supabase: db.client } })).rejects.toThrow('approved');
    expect(db.rpcCalls).toEqual([]);
  });
  it('does not expose callers to non-admins', async () => {
    const db = assistantDb('senior_consultant');
    const handler = readAssistantCallers as unknown as (args: { context: { userId: string; supabase: unknown } }) => Promise<unknown>;
    expect(await handler({ context: { userId: own, supabase: db.client } })).toEqual([]);
  });
});
