import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ rpc: vi.fn(), open: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({ createServerFn: () => {
  const builder = { middleware: () => builder, inputValidator: () => builder, handler: (fn: unknown) => fn };
  return builder;
} }));
vi.mock('@/integrations/supabase/auth-middleware', () => ({ requireSupabaseAuth: {} }));
vi.mock('@/lib/contact-preferences.server', () => ({ assertContactOpen: state.open }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { rpc: state.rpc } }));

import { startCall, getAgentStatus, listCallingAgents, saveCallingAgent } from './voiso.functions';

const context = {
  userId: 'caller-fixture',
  supabase: {
    from: (table: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({
      data: table === 'profiles' ? { voiso_user_id: '22845' } : { id: 'lead-fixture', phone: '+447700900123', full_name: 'Fixture' },
      error: null,
    }) }) }) }),
    rpc: async () => ({ data: true, error: null }),
  },
};
const callHandler = startCall as unknown as (args: { data: { leadId: string }; context: typeof context }) => Promise<unknown>;
const statusHandler = getAgentStatus as unknown as (args: { context: typeof context }) => Promise<unknown>;
const saveHandler = saveCallingAgent as unknown as (args: { data: { memberId: string; agentId: string }; context: typeof context }) => Promise<unknown>;
const listHandler = listCallingAgents as unknown as (args: { context: typeof context }) => Promise<unknown>;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('VOISO_DOMAIN', 'https://phone.example.test');
  vi.stubEnv('VOISO_API_KEY', 'test-key');
  state.open.mockResolvedValue(undefined);
  state.rpc.mockResolvedValue({ data: 'reservation-fixture', error: null });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Voiso missing-agent protection', () => {
  it('rejects saving a removed agent before updating the profile', async () => {
    const from = vi.fn();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 404 })));
    const saveContext = { ...context, supabase: { ...context.supabase, from } };
    await expect(saveHandler({ data: { memberId: 'member-fixture', agentId: '22845' }, context: saveContext })).rejects.toThrow('not a current Voiso user');
    expect(from).not.toHaveBeenCalled();
  });
  it('saves a verified current agent ID', async () => {
    const eq = vi.fn().mockResolvedValue({ error: null });
    const update = vi.fn().mockReturnValue({ eq });
    const saveContext = { ...context, supabase: { ...context.supabase, from: vi.fn().mockReturnValue({ update }) } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"user":{"id":23339}}', { status: 200 })));
    await expect(saveHandler({ data: { memberId: 'member-fixture', agentId: '23339' }, context: saveContext })).resolves.toEqual({ ok: true });
    expect(update).toHaveBeenCalledWith({ voiso_user_id: '23339' });
    expect(eq).toHaveBeenCalledWith('id', 'member-fixture');
  });
  it('lists current phone-system agents for the Admin selector', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ users: [
      { id: 23339, name: 'Sidhant20', email: 'sidhant20@servingfoxes.com', extension: '1555', status: 'offline' },
      { id: 23340, name: 'Sabiya22', email: 'sabiya22@servingfoxes.com', extension: '1101', status: 'offline' },
    ] }), { status: 200 })));
    await expect(listHandler({ context })).resolves.toEqual([
      { id: '23339', name: 'Sidhant20', email: 'sidhant20@servingfoxes.com', extension: '1555', status: 'offline' },
      { id: '23340', name: 'Sabiya22', email: 'sabiya22@servingfoxes.com', extension: '1101', status: 'offline' },
    ]);
  });
  it('keeps caller-link changes Admin-only', async () => {
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
    const saveContext = { ...context, supabase: { ...context.supabase, rpc: async () => ({ data: false, error: null }) } };
    await expect(saveHandler({ data: { memberId: 'member-fixture', agentId: '22820' }, context: saveContext })).rejects.toThrow('Only Admin');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('does not reserve or dial when the configured agent returns 404', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('{}', { status: 404 }));
    vi.stubGlobal('fetch', fetcher);
    await expect(callHandler({ data: { leadId: 'lead-fixture' }, context })).rejects.toThrow('saved phone agent no longer exists');
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://phone.example.test/api/v4/users/22845');
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it('gives the same actionable missing-agent error on the status check', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 404 })));
    await expect(statusHandler({ context })).rejects.toThrow('Admin → Callers');
  });
  it('preserves the configured agent on successful calls, without fallback', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response('{"user":{"id":22845,"status":"available"}}'))
      .mockResolvedValueOnce(new Response('{"call_id":"call-fixture"}'));
    vi.stubGlobal('fetch', fetcher);
    await expect(callHandler({ data: { leadId: 'lead-fixture' }, context })).resolves.toEqual({ ok: true, callId: 'call-fixture' });
    const request = fetcher.mock.calls[1]?.[1] as RequestInit | undefined;
    expect(JSON.parse(String(request?.body))).toMatchObject({ user_id: '22845' });
    expect(state.rpc).toHaveBeenCalledWith('reserve_prospect_call', { p_lead: 'lead-fixture', p_actor: 'caller-fixture' });
    expect(state.rpc).toHaveBeenCalledWith('finish_prospect_call', { p_lead: 'lead-fixture', p_reservation: 'reservation-fixture', p_started: true });
  });
  it('still blocks opted-out leads before any phone request', async () => {
    state.open.mockRejectedValue(new Error('Contact stopped'));
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
    await expect(callHandler({ data: { leadId: 'lead-fixture' }, context })).rejects.toThrow('Contact stopped');
    expect(fetcher).not.toHaveBeenCalled();
    expect(state.rpc).not.toHaveBeenCalled();
  });
});