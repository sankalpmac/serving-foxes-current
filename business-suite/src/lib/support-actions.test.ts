import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

const state = vi.hoisted(() => ({ open: true, deny: false, revoke: false, failed: false, unknown: false, limit: false, provider: vi.fn(), sync: vi.fn(), rpc: vi.fn(), voiso: vi.fn() }));
vi.mock('./sms-followups.server', () => ({ syncSmsInbox: state.sync, twilioRequest: async (_path: string, body: unknown) => {
  state.provider(body);
  if (state.failed) throw new Error('Twilio [400]: refused');
  if (state.unknown) throw new Error('Network interrupted');
  return { sid: 'SM-fixture' };
} }));
vi.mock('./voiso.functions', () => ({ VoisoRejected: class extends Error {}, voisoFetch: async (path: string, init?: RequestInit) => { state.voiso(path, init); return path.includes('/users/') ? { user: { id: 22845 } } : { call_id: 'call-fixture' }; } }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { rpc: async (name: string, args: unknown) => {
  state.rpc(name, args);
  if (name === 'support_reserve_action') {
    if (state.revoke) state.open = false;
    return { data: '33333333-3333-4333-8333-333333333333', error: state.limit ? { message: 'five-message SMS limit' } : null };
  }
  return { data: null, error: null };
} } }));
import { performSupportAction } from './support-actions.server';
import { supportActionSchema, supportSmsBody } from './support-actions';

const contactId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const db = {
  rpc: async () => ({ error: state.deny ? { message: 'Support access denied' } : null, data: { contact: { id: contactId, phone: '447700900123' }, contact_open: state.open } }),
  from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { status: 'approved', voiso_user_id: '22845' }, error: null }) }) }) }),
} as unknown as SupabaseClient<Database>;
const sms = { contactId, channel: 'sms' as const, body: 'Hello', consent: true as const, consentNote: 'Customer agreed on the call today' };
beforeEach(() => { vi.clearAllMocks(); Object.assign(state, { open: true, deny: false, revoke: false, failed: false, unknown: false, limit: false }); state.sync.mockResolvedValue(undefined); });
describe('Support business-account actions', () => {
  it('rejects SMS without explicit agreement', () => {
    expect(supportActionSchema.safeParse({ ...sms, consent: false }).success).toBe(false);
  });
  it('requires a recorded agreement note', () => {
    expect(supportActionSchema.safeParse({ ...sms, consentNote: '' }).success).toBe(false);
  });
  it('appends the required opt-out line', () => {
    expect(supportSmsBody('Hello')).toBe('Hello Reply STOP to opt out.');
  });
  it('blocks non-Support access before calling providers', async () => {
    state.deny = true;
    await expect(performSupportAction(db, userId, sms)).rejects.toThrow('Support access denied');
    expect(state.provider).not.toHaveBeenCalled(); expect(state.rpc).not.toHaveBeenCalled();
  });
  it('blocks opted-out contacts before reserving', async () => {
    state.open = false;
    await expect(performSupportAction(db, userId, sms)).rejects.toThrow('opted out');
    expect(state.provider).not.toHaveBeenCalled(); expect(state.rpc).not.toHaveBeenCalled();
  });
  it('checks the inbox and sends through the connected Twilio sender', async () => {
    await expect(performSupportAction(db, userId, sms)).resolves.toEqual({ accepted: true, providerId: 'SM-fixture' });
    expect(state.sync).toHaveBeenCalledOnce();
    expect(state.provider).toHaveBeenCalledWith({ To: '+447700900123', From: '+447700148597', Body: 'Hello Reply STOP to opt out.' });
    expect(state.rpc).toHaveBeenCalledWith('support_finish_action', expect.objectContaining({ p_provider_id: 'SM-fixture', p_state: 'accepted' }));
  });
  it('does not send when inbox verification fails', async () => {
    state.sync.mockRejectedValue(new Error('Inbox unavailable'));
    await expect(performSupportAction(db, userId, sms)).rejects.toThrow('Inbox unavailable');
    expect(state.provider).not.toHaveBeenCalled(); expect(state.rpc).not.toHaveBeenCalled();
  });
  it('rechecks opt-out after reservation', async () => {
    state.revoke = true;
    await expect(performSupportAction(db, userId, sms)).rejects.toThrow('opted out');
    expect(state.provider).not.toHaveBeenCalled();
    expect(state.rpc).toHaveBeenCalledWith('support_finish_action', expect.objectContaining({ p_state: 'failed' }));
  });
  it('respects database SMS limits without a provider send', async () => {
    state.limit = true;
    await expect(performSupportAction(db, userId, sms)).rejects.toThrow('five-message SMS limit');
    expect(state.provider).not.toHaveBeenCalled();
  });
  it('records definite SMS failures', async () => {
    state.failed = true;
    await expect(performSupportAction(db, userId, sms)).rejects.toThrow('Twilio [400]');
    expect(state.rpc).toHaveBeenCalledWith('support_finish_action', expect.objectContaining({ p_state: 'failed' }));
  });
  it('keeps ambiguous sends unresolved rather than retrying', async () => {
    state.unknown = true;
    await expect(performSupportAction(db, userId, sms)).rejects.toThrow('Network interrupted');
    expect(state.rpc).toHaveBeenCalledWith('support_finish_action', expect.objectContaining({ p_state: 'unknown' }));
    expect(state.provider).toHaveBeenCalledOnce();
  });
  it('uses the signed-in Voiso agent for Support without creating a CRM lead', async () => {
    await expect(performSupportAction(db, userId, { contactId, channel: 'call' })).resolves.toEqual({ accepted: true, providerId: 'call-fixture' });
    expect(state.voiso).toHaveBeenCalledWith('/api/v4/users/22845', undefined);
    const request = state.voiso.mock.calls.find(call => call[0] === '/api/v4/voice/calls')?.[1] as RequestInit | undefined;
    expect(JSON.parse(String(request?.body))).toEqual({ user_id: '22845', phone_number: '447700900123', source: { system: 'Serving Foxes Customer Support', account_id: contactId } });
  });
});