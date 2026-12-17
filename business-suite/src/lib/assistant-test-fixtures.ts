import { DateTime } from 'luxon';
import type { Reminder } from './member-reminders';
import type { AssistantDb } from './assistant-data';
export const own = '00000000-0000-4000-8000-000000000001';
export const other = '00000000-0000-4000-8000-000000000002';
export function reminder(id: string, channel: Reminder['channel']): Reminder {
  const due = DateTime.now().setZone('Europe/London').startOf('day').plus({ hours: 10 }).toISO() ?? '';
  return { lead_id: id, channel, due_at: due, task_id: null, title: '', reason: null, bucket: 'upcoming', last_contact_at: null,
    lead: { id, assigned_to: own, full_name: 'Own prospect', company: 'Own company', last_call_outcome: 'interested', follow_up_at: due } as Reminder['lead'] };
}
export function assistantDb(role = 'member', rows: Reminder[] = [], status = 'approved') {
  const reads: { table: string; method: string; args: unknown[] }[] = [];
  const rpcCalls: { name: string; args: Record<string, unknown> }[] = [];
  const client = { from(table: string) {
    let single = false;
    const query: Record<string, unknown> = {};
    for (const method of ['select','eq','is','not','in','or','ilike','gte','lt','order','limit','maybeSingle']) query[method] = (...args: unknown[]) => {
      reads.push({ table, method, args }); if (method === 'maybeSingle') single = true; return query;
    };
    query['then'] = (resolve: (value: unknown) => unknown) => Promise.resolve(resolve({ data: table === 'user_roles' ? [{ role }] : table === 'profiles' ? (single ? { id: own, full_name: 'Own Member', email: 'own@example.com', status } : [{ id: own, full_name: 'Own Member' }]) : single ? null : [], error: null, count: 0 }));
    return query;
  }, async rpc(name: string, args: Record<string, unknown>) {
    rpcCalls.push({ name, args });
    if (name === 'member_follow_up_reminders') return { data: { rows, total: new Set(rows.map(r => r.lead_id)).size }, error: null };
    if (name === 'member_performance') return { data: { assigned: 70, interested: 8, days: { '2026-12-07': 12 }, interested_days: { '2026-12-07': 3 }, real_days: { '2026-12-07': 5 } }, error: null };
    return { data: [], error: null };
  } };
  return { client: client as unknown as AssistantDb, reads, rpcCalls };
}
