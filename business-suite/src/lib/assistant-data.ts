import { DateTime } from 'luxon';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { groupReminderProspects, reminderSummary, type Reminder, type Reminders } from './member-reminders';

export type AssistantScope = { userId: string; admin: boolean };
export type AssistantDb = SupabaseClient<Database>;

export async function assistantScope(db: AssistantDb, userId: string): Promise<AssistantScope> {
  const [profile, roles] = await Promise.all([
    db.from('profiles').select('status').eq('id', userId).maybeSingle(),
    db.from('user_roles').select('role').eq('user_id', userId).limit(5),
  ]);
  if (profile.error || roles.error || profile.data?.status !== 'approved') throw new Error('An approved account is required.');
  return { userId, admin: (roles.data ?? []).some(row => row.role === 'admin' || row.role === 'super_admin') };
}

export function assistantOwner(scope: AssistantScope, requested?: string): string | undefined {
  if (!scope.admin && requested && requested !== scope.userId) throw new Error('Only your own data is available in Assistant.');
  return scope.admin ? requested : scope.userId;
}

export function assistantPeriod(period: string, now = new Date()) {
  const day = DateTime.fromJSDate(now).setZone('Europe/London');
  const unit = period === 'week' ? 'week' : period === 'month' ? 'month' : 'day';
  return { start: day.startOf(unit).toISO() ?? '', end: day.startOf(unit).plus({ [unit + 's']: 1 }).toISO() ?? '',
    startDay: day.startOf(unit).toISODate() ?? '', endDay: day.endOf(unit).toISODate() ?? '', allTime: period === 'all' };
}

/** The same paged RPC and grouping as useMemberReminders; no eligibility copy. */
export async function assistantReminders(db: AssistantDb, scope: AssistantScope, requested?: string) {
  const owner = assistantOwner(scope, requested);
  let members: { id: string; full_name: string | null }[] = [{ id: owner ?? scope.userId, full_name: null }];
  if (!owner) {
    const r = await db.from('profiles').select('id,full_name').order('id').limit(501);
    if (r.error || r.data.length > 500) throw new Error('Could not completely load members. Choose one member.');
    members = r.data;
  }
  const rows: Reminder[] = [];
  for (const member of members) {
    let pages = 1;
    for (let page = 0; page < pages; page++) {
      const r = await db.rpc('member_follow_up_reminders', { p_member: member.id, p_bucket: 'all', p_channel: 'all', p_page: page });
      if (r.error) throw new Error('Could not load live follow-ups.');
      const data = r.data as unknown as Reminders;
      if (!data || !Array.isArray(data.rows) || typeof data.total !== 'number') throw new Error('Incomplete follow-up response.');
      if (!scope.admin && data.rows.some(row => row.lead.assigned_to !== scope.userId)) throw new Error('Only your own follow-ups are available.');
      pages = Math.max(1, Math.ceil(data.total / 50));
      if (pages > 200) throw new Error('Too many follow-ups. Choose one member.');
      rows.push(...data.rows.map(row => ({ ...row, member_name: member.full_name || 'Member' })));
    }
  }
  return { rows, prospects: groupReminderProspects(rows), summary: reminderSummary(rows) };
}

export async function assistantPerformance(db: AssistantDb, scope: AssistantScope, requested: string, period: string) {
  const owner = assistantOwner(scope, requested) ?? scope.userId;
  const r = await db.rpc('member_performance', { p_user: owner, p_tz: 'Europe/London' });
  if (r.error || !r.data) throw new Error('Could not load Performance.');
  const data = r.data as Record<string, unknown>;
  const range = assistantPeriod(period);
  const sum = (key: string) => Object.entries((data[key] ?? {}) as Record<string, number>)
    .reduce((total, [date, count]) => total + (range.allTime || (date >= range.startDay && date <= range.endDay) ? count : 0), 0);
  return { source: 'My Performance', period,
    metric_definitions: { inventory_and_all_time: 'Overall Performance: current assigned inventory and distinct prospects credited to the caller using their latest logged outcome.', selected_period: 'Period activity: sum of daily figures. The same prospect may count on different days; Interested activity is NOT a distinct all-time prospect total.' },
    inventory_and_all_time: data,
    selected_period: { logged_attempts: sum('days'), interested: sum('interested_days'), connected: sum('connected_days'), real_calls: sum('real_days'), dialed_calls: sum('dialed_days') } };
}