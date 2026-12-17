import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { LeadContactsButton } from './LeadContactsButton';
import { EscalateFollowUp } from './EscalateFollowUp';
import { ReminderLeadPanel } from './MemberReminders';

/** Open one canonical prospect at a time; Assistant's stricter own-only scope applies. */
export function AssistantProspectPanel({ leadId }: { leadId: string }) {
  const { user, role } = useAuth();
  const lead = useQuery({
    queryKey: ['assistant-action-lead', user?.id, role, leadId],
    enabled: Boolean(user?.id),
    refetchInterval: 30_000,
    queryFn: async () => {
      if (!user) throw new Error('Please sign in again.');
      let query = supabase.from('leads').select('*').eq('id', leadId);
      if (role !== 'admin') query = query.eq('assigned_to', user.id);
      const result = await query.maybeSingle();
      if (result.error) throw result.error;
      return result.data;
    },
  });
  if (lead.isPending) return <p className="text-sm text-muted-foreground">Loading prospect…</p>;
  if (lead.error || !lead.data) return <p role="alert" className="text-sm text-destructive">This prospect is not available in your current view.</p>;
  return <section aria-label={`Follow-up actions for ${lead.data.full_name}`} className="min-w-0 border-y border-border py-4">
    <div className="flex flex-wrap items-center gap-2">
      <h3 className="mr-auto break-words text-sm font-semibold">{lead.data.full_name} · {lead.data.company}</h3>
      <LeadContactsButton lead={lead.data}/>
      <EscalateFollowUp lead={lead.data}/>
    </div>
    <ReminderLeadPanel leadId={leadId}/>
  </section>;
}