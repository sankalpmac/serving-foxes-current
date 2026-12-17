import { DateTime } from 'luxon';
import type { Database } from '@/integrations/supabase/types';
import type { Channel } from './follow-up-engine';

export type ReminderBucket = 'due' | 'upcoming' | 'blocked' | 'all';
export type Reminder = {
  lead_id: string; channel: Channel; due_at: string; task_id: string | null;
  title: string; reason: string | null; bucket: ReminderBucket; last_contact_at: string | null;
  lead: Database['public']['Tables']['leads']['Row'];
  member_name?: string;
};
export type ReminderListKind = 'active' | 'callbacks' | 'undated' | 'scheduled' | 'overdue' | 'today' | 'upcoming';
export type ReminderSummary = Record<Exclude<ReminderListKind,'scheduled'>,number>;
export type Reminders = { rows: Reminder[]; total: number; counts: Record<ReminderBucket, number>; channels: Partial<Record<Channel, number>>; summary?: ReminderSummary };
export type ReminderProspect = { lead_id: string; lead: Reminder['lead']; reminders: Reminder[] };

export type ReminderScope = { prospectIds?: readonly string[]; search?: string; kind?: ReminderListKind };

export function scopedReminders(rows: Reminder[], scope: ReminderScope): Reminder[] {
  const ids = scope.prospectIds ? new Set(scope.prospectIds) : null;
  const term = scope.search?.trim().toLocaleLowerCase();
  return rows.filter(row => (!ids || ids.has(row.lead_id)) && (!term ||
    [row.lead.full_name, row.lead.company, row.lead.phone, row.lead.email]
      .some(value => value?.toLocaleLowerCase().includes(term))));
}

export function reminderListRows(rows: Reminder[], kind: ReminderListKind, now = new Date().toISOString()): Reminder[] {
  const today = DateTime.fromISO(now).setZone('Europe/London').startOf('day');
  const tomorrow = today.plus({days:1});
  return groupReminderProspects(rows).filter(group => {
    if(kind==='active')return true;
    if(kind==='callbacks')return group.lead.last_call_outcome==='callback';
    if(kind==='undated')return group.reminders.some(row=>row.channel==='call_script'&&!row.lead.follow_up_at);
    return group.reminders.some(row=>{
      // An undated call's last-contact fallback isn't an appointment date.
      if(row.channel==='call_script'&&!row.lead.follow_up_at)return false;
      const at=DateTime.fromISO(row.due_at).setZone('Europe/London');
      if(!at.isValid)return false;
      if(kind==='overdue')return at<today;
      if(kind==='today')return at>=today&&at<tomorrow;
      if(kind==='upcoming')return at>=tomorrow;
      return at>=today;
    });
  }).flatMap(group=>group.reminders);
}

export function reminderSummary(rows: Reminder[], now = new Date().toISOString()): ReminderSummary {
  const count=(kind: ReminderListKind)=>groupReminderProspects(reminderListRows(rows,kind,now)).length;
  return {active:count('active'),callbacks:count('callbacks'),undated:count('undated'),overdue:count('overdue'),today:count('today'),upcoming:count('upcoming')};
}

export function groupReminderProspects(rows: Reminder[]): ReminderProspect[] {
  const groups = new Map<string, ReminderProspect>();
  for (const row of rows) {
    let group = groups.get(row.lead_id);
    if (!group) {
      group = { lead_id: row.lead_id, lead: row.lead, reminders: [] };
      groups.set(row.lead_id, group);
    }
    if (!group.reminders.some(item => item.channel === row.channel)) group.reminders.push(row);
  }
  return [...groups.values()].sort((a, b) =>
    Math.min(...a.reminders.map(row => Date.parse(row.due_at))) - Math.min(...b.reminders.map(row => Date.parse(row.due_at))) || a.lead_id.localeCompare(b.lead_id));
}

export type ReminderDates = { from?: string; to?: string };
export type ReminderPeriod = 'all' | 'day' | 'week' | 'month';

export function reminderPeriodDates(period: ReminderPeriod, now: string): ReminderDates {
  if (period === 'all') return {};
  const date = DateTime.fromISO(now).setZone('Europe/London');
  const from = date.startOf(period).toISODate();
  const to = date.endOf(period).toISODate();
  return from && to ? { from, to } : {};
}

export function reminderMatchesDates(row: Reminder, dates: ReminderDates): boolean {
  if (!dates.from && !dates.to) return true;
  const day = DateTime.fromISO(row.due_at).setZone('Europe/London').toISODate();
  return Boolean(day && (!dates.from || day >= dates.from) && (!dates.to || day <= dates.to));
}

export function prospectReminders(rows: Reminder[], bucket: ReminderBucket, channel: Channel | 'all', page: number, dates: ReminderDates = {}): Reminders {
  const groups = groupReminderProspects(rows).filter(group => group.reminders.some(row => reminderMatchesDates(row, dates)));
  const counts: Reminders['counts'] = { due: 0, upcoming: 0, blocked: 0, all: groups.length };
  const channels: Reminders['channels'] = {};
  for (const group of groups) {
    for (const state of ['due', 'upcoming', 'blocked'] as const) {
      if (group.reminders.some(row => row.bucket === state && reminderMatchesDates(row, dates))) counts[state] += 1;
    }
    for (const row of group.reminders.filter(row => reminderMatchesDates(row, dates))) channels[row.channel] = (channels[row.channel] ?? 0) + 1;
  }
  const selected = groups.filter(group => group.reminders.some(row =>
    (bucket === 'all' || row.bucket === bucket) && (channel === 'all' || row.channel === channel) && reminderMatchesDates(row, dates)));
  return { rows: selected.slice(page * 50, (page + 1) * 50).flatMap(group => group.reminders), total: selected.length, counts, channels };
}
export function reminderTime(at: string) {
  return DateTime.fromISO(at).setZone('Europe/London').toFormat('ccc d LLL · HH:mm');
}
export function reminderBucket(at: string, reason: string | null, now: string): ReminderBucket {
  return reason ? 'blocked' : Date.parse(at) <= Date.parse(now) ? 'due' : 'upcoming';
}
export function remindersAllowed(viewer: string | undefined, member: string, admin: boolean, role?: string | null) {
  return Boolean(viewer) && (viewer === member || canViewAllReminders(role, admin));
}
// The Everyone follow-ups view is for Admin and Team Leaders only; members always see just their own.
export function canViewAllReminders(role: string | null | undefined, admin: boolean) {
  return Boolean(admin || role === 'senior_consultant');
}
export function canViewMemberFollowUps(viewer: string | undefined, member: string, admin: boolean, role: string | null | undefined, _leadId?: string) {
  return remindersAllowed(viewer, member, admin, role);
}