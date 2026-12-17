import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import { prospectReminders, scopedReminders, reminderListRows, reminderSummary, canViewMemberFollowUps, canViewAllReminders, type Reminder, type ReminderBucket, type ReminderDates, type ReminderScope, type Reminders } from '@/lib/member-reminders';
import type { Channel } from '@/lib/follow-up-engine';

export function useMemberReminders(member: string, bucket: ReminderBucket = 'due', channel: Channel | 'all' = 'all', page = 0, leadId?: string, everyone = false, dates: ReminderDates = {}, scope: ReminderScope = {}) {
  const { user, role, isAdmin, isApproved } = useAuth();
  const canSeeEveryone = canViewAllReminders(role, isAdmin);
  return useQuery({
    queryKey: ['member-reminders', member, leadId ?? 'all', everyone ? 'everyone' : 'member'],
    enabled: isApproved && canViewMemberFollowUps(user?.id, member, isAdmin, role, leadId) && (!everyone || canSeeEveryone),
    staleTime: 15_000, refetchInterval: 30_000,
    queryFn: async (): Promise<Reminder[]> => {
      // Reuse the per-member RPC; never widen the schedule's permissions.
      if (everyone && !canSeeEveryone) throw new Error('Only Admin and Team Leaders can view everyone’s follow-ups.');
      const fetchMember = async (memberId: string, name?: string): Promise<Reminder[]> => {
      const fetchPage = async (index: number) => {
      const r = await supabase.rpc('member_follow_up_reminders', {
        p_member: memberId, p_bucket: 'all', p_channel: 'all', p_page: index,
        ...(leadId ? { p_lead: leadId } : {}),
      });
      if (r.error) throw r.error;
      return r.data as unknown as Reminders;
      };
      const first = await fetchPage(0);
      const rows = [...first.rows];
      const pages = Math.ceil(first.total / 50);
      for (let index = 1; index < pages; index += 4) {
        const batch = await Promise.all(Array.from({ length: Math.min(4, pages - index) }, (_, offset) => fetchPage(index + offset)));
        rows.push(...batch.flatMap(result => result.rows));
      }
      return name ? rows.map(row => ({ ...row, member_name: name })) : rows;
      };
      if (!everyone) return fetchMember(member);
      const members: { id: string; full_name: string | null }[] = [];
      let after: string | undefined;
      for (;;) {
        let request = supabase.from('profiles').select('id,full_name').order('id').limit(500);
        if (after) request = request.gt('id', after);
        const result = await request;
        if (result.error) throw result.error;
        members.push(...result.data);
        if (result.data.length < 500) break;
        const last = result.data.at(-1);
        if (!last) break;
        after = last.id;
      }
      const rows: Reminder[] = [];
      for (let index = 0; index < members.length; index += 4) {
        const batch = await Promise.all(members.slice(index, index + 4).map(person => fetchMember(person.id, person.full_name || 'Team member')));
        rows.push(...batch.flat());
      }
      return rows;
    },
    select: rows => {
      const scoped=scopedReminders(rows,scope);
      const selected=scope.kind?reminderListRows(scoped,scope.kind):scoped;
      return {...prospectReminders(selected,bucket,channel,page,dates),summary:reminderSummary(scoped)};
    },
  });
}