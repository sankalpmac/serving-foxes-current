import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ role: 'admin', validToken: true, open: true, rateBlocked: false, hasLead: true,
  assignedTo: '22222222-2222-4222-8222-222222222222' as string | null, revokeOnClaim: false,
  provider: vi.fn(), claims: vi.fn(), rpc: vi.fn(), inbox: vi.fn(), providerFailure: false, saveFailure: false, inboundAt: '',
}));
const contactId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const numberId = '33333333-3333-4333-8333-333333333333';
function context() { return { contact: { id: contactId, name: 'Support fixture', phone: '+447700900123', email: 'support-fixture@example.test', whatsapp_number_id: numberId, email_assigned_to: state.assignedTo }, contact_open: state.open, last_inbound_at: state.inboundAt, lead_id: state.hasLead ? '44444444-4444-4444-8444-444444444444' : null, lead_email: 'support-fixture@example.test', email_kind: 'funding' }; }
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({
  auth: { getUser: async (token: string) => { state.claims(token); return { error: state.validToken ? null : { message: 'expired' }, data: { user: state.validToken ? { id: userId } : null } }; } },
  rpc: async (name: string, args: Record<string, unknown>) => {
    state.rpc(name, args);
    if (name === 'has_role') return { data: args['_role'] === state.role, error: null };
    return { data: context(), error: null };
  },
}) }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: {
  rpc: async (name: string, args: Record<string, unknown>) => {
    state.rpc(name, args);
    if (name === 'support_reserve_send' && state.revokeOnClaim) state.assignedTo = null;
    if (name === 'support_reserve_send') return { data: '55555555-5555-4555-8555-555555555555', error: state.rateBlocked ? { message: 'Support rate limit: maximum 30 sends per user per rolling minute.' } : null };
    if (name === 'support_finish_send' && state.saveFailure) return { error: { message: 'storage failed' } };
    return { data: null, error: null };
  },
  from: () => ({ select: () => ({ eq: () => ({ single: async () => { state.inbox(); return { data: { sender_email: 'funding@example.test', sender_name: 'Serving Foxes' }, error: null }; } }) }) }),
} }));
vi.mock('./whatsapp-account.server', () => ({ loadWhatsAppNumber: async () => ({ id: numberId, purpose: 'outbound', active: true, phone_number_id: 'provider-number', account_paused: false }), directNumberHealth: vi.fn() }));
vi.mock('./whatsapp-account', () => ({ accountRoute: () => ({ mode: 'gateway' }) }));
vi.mock('./whatsapp.server', () => ({
  whatsappTemplates: async () => [{ name: 'hello', language: 'en_GB', status: 'APPROVED', components: [{ type: 'BODY', text: 'Hello {{1}}' }] }, { name: 'pending', language: 'en_GB', status: 'PENDING', components: [] }],
  whatsappRequest: async (path: string) => {
    if (path.startsWith('/phone_number')) return { id: 'provider-number' };
    state.provider('whatsapp'); if (state.providerFailure) throw new Error('WhatsApp [400]: invalid recipient');
    return { messages: [{ id: 'wamid-fixture' }] };
  },
}));
vi.mock('./gmail.server', () => ({ buildRawEmail: () => 'fixture-mime', resolveSenderMailbox: async () => ({ connectionKey: 'fixture' }), sendRawEmail: async () => { state.provider('email'); return { id: 'gmail-fixture', threadId: 'thread-fixture' }; } }));

import { handleSupportSend } from './support-send.server';
function request(body: unknown, bearer = true) { return new Request('http://localhost:8080/api/public/support-send', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(bearer ? { Authorization: 'Bearer fixture-token' } : {}) }, body: JSON.stringify(body) }); }
beforeEach(() => {
  vi.clearAllMocks(); Object.assign(state, { role: 'admin', validToken: true, open: true, rateBlocked: false, hasLead: true, providerFailure: false, saveFailure: false, assignedTo: userId, revokeOnClaim: false, inboundAt: new Date().toISOString() });
  process.env['SUPABASE_URL'] = 'https://backend.example.test'; process.env['SUPABASE_PUBLISHABLE_KEY'] = 'fixture'; process.env['LOVABLE_API_KEY'] = 'fixture';
});
describe('support endpoint protections', () => {
  it.each([null, '66666666-6666-4666-8666-666666666666'])('refuses email without assignment to the caller (%s)', async assignedTo => {
    state.assignedTo = assignedTo;
    const result = await handleSupportSend(request({ contact_id: contactId, channel: 'email', subject: 'Hello', body: 'Hello' }));
    expect(result.status).toBe(403); expect(state.provider).not.toHaveBeenCalled(); expect(state.inbox).not.toHaveBeenCalled();
    expect(state.rpc.mock.calls.some(c => c[0] === 'support_reserve_send')).toBe(false);
  });
  it('rechecks removed assignment immediately before email dispatch', async () => {
    state.revokeOnClaim = true;
    const result = await handleSupportSend(request({ contact_id: contactId, channel: 'email', subject: 'Hello', body: 'Hello' }));
    expect(result.status).toBe(403); expect(state.provider).not.toHaveBeenCalled();
    expect(state.rpc).toHaveBeenCalledWith('support_fail_send', expect.objectContaining({ p_unknown: false }));
  });
  it('does not require an email assignment for WhatsApp', async () => {
    state.assignedTo = null;
    const result = await handleSupportSend(request({ contact_id: contactId, channel: 'whatsapp', body: 'Hello' }));
    expect(result.status).toBe(200); expect(state.provider).toHaveBeenCalledWith('whatsapp');
  });
  it('does not let Super Admin bypass email assignment', async () => {
    state.role = 'super_admin'; state.assignedTo = null;
    const result = await handleSupportSend(request({ contact_id: contactId, channel: 'email', subject: 'Hello', body: 'Hello' }));
    expect(result.status).toBe(403); expect(state.provider).not.toHaveBeenCalled();
  });
  it('returns 401 with CORS when the bearer is missing or invalid', async () => {
    expect((await handleSupportSend(request({}, false))).status).toBe(401);
    state.validToken = false;
    const result = await handleSupportSend(request({})); expect(result.status).toBe(401);
    expect(result.headers.get('Access-Control-Allow-Origin')).toBe('*'); expect(state.provider).not.toHaveBeenCalled();
  });
  it.each(['member', 'senior_consultant', 'hr_consultant'])('refuses %s before reading contacts', async role => {
    state.role = role; const result = await handleSupportSend(request({ contact_id: contactId, channel: 'whatsapp', body: 'Hello' }));
    expect(result.status).toBe(403); expect(state.rpc.mock.calls.some(c => c[0] === 'support_send_context')).toBe(false); expect(state.provider).not.toHaveBeenCalled();
  });
  it('blocks opted-out contacts before a provider call or reservation', async () => {
    state.open = false; const result = await handleSupportSend(request({ contact_id: contactId, channel: 'email', subject: 'Hello', body: 'Hello' }));
    expect(result.status).toBe(403); expect(await result.json()).toMatchObject({ ok: false, error: expect.stringContaining('opted out') }); expect(state.provider).not.toHaveBeenCalled(); expect(state.inbox).not.toHaveBeenCalled();
  });
  it('returns 429 with a clear error when the database refuses attempt 31', async () => {
    state.rateBlocked = true; const result = await handleSupportSend(request({ contact_id: contactId, channel: 'whatsapp', body: 'Hello' }));
    expect(result.status).toBe(429); expect(await result.json()).toMatchObject({ ok: false, error: expect.stringContaining('30 sends') }); expect(state.provider).not.toHaveBeenCalled();
  });
  it('returns only approved templates, without sending or spending rate budget', async () => {
    state.role = 'super_admin'; const result = await handleSupportSend(request({ contact_id: contactId, action: 'templates' }));
    expect(await result.json()).toMatchObject({ ok: true, templates: [{ template_id: 'hello:en_GB' }] });
    expect(state.provider).not.toHaveBeenCalled(); expect(state.rpc.mock.calls.some(c => c[0] === 'support_reserve_send')).toBe(false);
  });
  it('records WhatsApp acceptance atomically through the shared message history RPC', async () => {
    const result = await handleSupportSend(request({ contact_id: contactId, channel: 'whatsapp', body: 'Hello' }));
    expect(await result.json()).toEqual({ ok: true, message_id: 'wamid-fixture' });
    expect(state.rpc).toHaveBeenCalledWith('support_finish_send', expect.objectContaining({ p_message_id: 'wamid-fixture', p_body: 'Hello' }));
  });
  it('blocks free text after 24 hours without spending a send reservation', async () => {
    state.inboundAt = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const result = await handleSupportSend(request({ contact_id: contactId, channel: 'whatsapp', body: 'Hello' }));
    expect(result.status).toBe(409); expect(state.provider).not.toHaveBeenCalled();
    expect(state.rpc.mock.calls.some(c => c[0] === 'support_reserve_send')).toBe(false);
  });
  it('allows an approved template after 24 hours and stores its rendered body', async () => {
    state.inboundAt = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    const result = await handleSupportSend(request({ contact_id: contactId, channel: 'whatsapp', body: 'Ignored draft', template_id: 'hello:en_GB', template_vars: ['Alex'] }));
    expect(result.status).toBe(200);
    expect(state.rpc).toHaveBeenCalledWith('support_finish_send', expect.objectContaining({ p_body: 'Hello Alex', p_template: 'hello' }));
  });
  it('records email through the existing history, not a new Suite lead', async () => {
    const result = await handleSupportSend(request({ contact_id: contactId, channel: 'email', subject: 'Hello', body: 'Hello' }));
    expect(await result.json()).toEqual({ ok: true, message_id: 'gmail-fixture' }); expect(state.provider).toHaveBeenCalledWith('email');
    expect(state.rpc).toHaveBeenCalledWith('support_finish_send', expect.objectContaining({ p_kind: 'funding', p_thread: 'thread-fixture' }));
  });
  it('does not send email or create a marketing lead for an unmatched contact', async () => {
    state.hasLead = false; const result = await handleSupportSend(request({ contact_id: contactId, channel: 'email', subject: 'Hello', body: 'Hello' }));
    expect(result.status).toBe(409); expect(state.provider).not.toHaveBeenCalled();
  });
  it('records a known provider refusal as a failed attempt', async () => {
    state.providerFailure = true; await handleSupportSend(request({ contact_id: contactId, channel: 'whatsapp', body: 'Hello' }));
    expect(state.rpc).toHaveBeenCalledWith('support_fail_send', expect.objectContaining({ p_unknown: false }));
  });
  it('retains the accepted provider id for review when history saving fails', async () => {
    state.saveFailure = true; const result = await handleSupportSend(request({ contact_id: contactId, channel: 'whatsapp', body: 'Hello' }));
    expect(result.status).toBe(502); expect(state.rpc).toHaveBeenCalledWith('support_fail_send', expect.objectContaining({ p_unknown: true, p_message_id: 'wamid-fixture' }));
  });
});