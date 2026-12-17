import { describe, expect, it } from 'vitest';
import { assistantOwner, assistantPeriod, assistantPerformance, assistantReminders } from './assistant-data';
import { assistantDb, own, other, reminder } from './assistant-test-fixtures';
import { ASSISTANT_TOOLS } from './assistant-chat.server';
const scope = { userId: own, admin: false };
describe('Assistant privacy and report parity', () => {
  it('rejects a forged owner regardless of client visibility', () => {
    expect(() => assistantOwner(scope, other)).toThrow('Only your own');
    expect(assistantOwner(scope)).toBe(own);
  });
  it('reads the same Performance RPC rather than counting current lead outcomes', async () => {
    const db = assistantDb();
    const r = await assistantPerformance(db.client, scope, own, 'all');
    expect(r.selected_period).toMatchObject({ logged_attempts: 12, interested: 3, real_calls: 5 });
    expect(db.rpcCalls).toEqual([{ name: 'member_performance', args: { p_user: own, p_tz: 'Europe/London' } }]);
  });
  it('uses London calendar days across daylight saving changes', () => {
    expect(assistantPeriod('day', new Date('2026-03-29T12:00:00Z'))).toMatchObject({ start: '2026-03-29T00:00:00.000+00:00', end: '2026-03-30T00:00:00.000+01:00' });
  });
  it('counts a prospect once across channels like Performance', async () => {
    const db = assistantDb('member', [reminder('one','sms'), reminder('one','email')]);
    const r = await assistantReminders(db.client, scope);
    expect(r.prospects).toHaveLength(1);
    expect(r.summary.active).toBe(1);
  });
  it('fails closed if a reminder response contains another member’s prospect', async () => {
    const row = reminder('foreign','sms');
    row.lead.assigned_to = other;
    const db = assistantDb('member', [row]);
    await expect(assistantReminders(db.client, scope)).rejects.toThrow('Only your own');
  });
  it('forces prospect search to current assignment', async () => {
    const db = assistantDb();
    await ASSISTANT_TOOLS['search_prospects']?.run(db.client, { query: 'company' }, scope);
    expect(db.reads).toContainEqual({ table: 'leads', method: 'eq', args: ['assigned_to', own] });
  });
  it('checks prospect ownership before reading private channel history', async () => {
    const db = assistantDb();
    await ASSISTANT_TOOLS['prospect_history']?.run(db.client, { lead_id: other }, scope);
    expect(db.reads.some(r => r.table === 'sms_messages' || r.table === 'call_logs')).toBe(false);
    expect(db.reads).toContainEqual({ table: 'leads', method: 'eq', args: ['assigned_to', own] });
  });
  it('rejects another member name instead of falling back to team data', async () => {
    const db = assistantDb();
    await expect(ASSISTANT_TOOLS['performance_analytics']?.run(db.client, { member_name: 'Other Person' }, scope)).rejects.toThrow('Only your own');
    expect(db.rpcCalls).toEqual([]);
  });
  it('removes Hiring lookup for every Assistant user', () => {
    expect(Object.keys(ASSISTANT_TOOLS)).not.toContain('hiring_candidates');
  });
  it('allows shared Learning without reading any member records', async () => {
    const db = assistantDb();
    const result = await ASSISTANT_TOOLS['learning_material']?.run(db.client, { topic: 'funding' }, scope);
    expect(result).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'YouLend', funding: expect.objectContaining({ categories: ['MCA'] }) })]));
    expect(db.reads).toEqual([]);
    expect(db.rpcCalls).toEqual([]);
  });
  for (const tool of ['team_members','support_contacts']) it(`denies ${tool} for non-admins even if RLS grants broader module access`, async () => {
    const db = assistantDb('hr_consultant');
    expect(await ASSISTANT_TOOLS[tool]?.run(db.client, {}, scope)).toMatchObject({ error: 'Only your own data is available in Assistant.' });
    expect(db.reads).toEqual([]);
  });
  it('gets own replies through the same member attribution RPC as See my replies', async () => {
    const db = assistantDb();
    await ASSISTANT_TOOLS['recent_replies']?.run(db.client, {}, scope);
    expect(db.rpcCalls).toEqual([{ name: 'member_prospect_replies', args: { _member: own, _everyone: false } }]);
  });
  it('does not expose team attendance', async () => {
    const db = assistantDb();
    await ASSISTANT_TOOLS['attendance_now']?.run(db.client, {}, scope);
    expect(db.reads).toContainEqual({ table: 'work_sessions', method: 'eq', args: ['user_id', own] });
  });
});
