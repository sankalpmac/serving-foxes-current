import { useState } from 'react';
import { emailReplyOutcome } from '@/lib/email-reply-screening';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { Link } from '@tanstack/react-router';
import { CalendarClock, GitBranch, Mail, MessageCircle, Phone, Send, ArrowDown } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { APPROVAL_FOLLOW_UP_TEMPLATES, RESULT_OPTIONS } from '@/lib/prospect-channel-results';
import { CallResultForm } from '@/components/CallResultForm';
import { LeadEmailButtons } from '@/components/LeadEmailButtons';
import { LeadWhatsAppButton } from '@/components/LeadWhatsAppButton';
import { ProspectCallButton } from '@/components/ProspectCallButton';
import { LeadSmsFollowUpButton } from '@/components/LeadSmsFollowUpButton';
import { useMemberReminders } from '@/hooks/useMemberReminders';
import { CHANNEL_LABEL, PRODUCT_LABEL } from '@/lib/follow-up-engine';
import { reminderTime, type Reminder } from '@/lib/member-reminders';
import { channelJourneyStages, followUpBranches, nextProspectFollowUp, type ChannelActivity, type JourneyTask, type FollowUpBranch } from '@/lib/prospect-follow-up-tree';

const ICONS = { call_script: Phone, email: Mail, whatsapp: MessageCircle, sms: Send };
const ACCENTS = {
  call_script: 'border-primary/40 bg-primary/5 text-primary',
  email: 'border-success/40 bg-success/5 text-success',
  whatsapp: 'border-chart-3/40 bg-chart-3/10 text-foreground',
  sms: 'border-chart-5/40 bg-chart-5/10 text-foreground',
};
const readable = (value: string) => value.replaceAll('_', ' ').replace(/^./, letter => letter.toUpperCase());
const dateLabel = (at: string | null) => at && Number.isFinite(Date.parse(at)) ? `${reminderTime(at)} UK` : 'Not scheduled';

function JourneyBranch({ lead, branch, tasks, ready, historyReady, callAllowed, saved }: {
  saved: { result: string; source: string } | undefined;
  lead: Reminder['lead']; branch: FollowUpBranch; tasks: JourneyTask[]; ready: boolean; historyReady: boolean; callAllowed: boolean;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [openApproval, setOpenApproval] = useState(false);
  const { user } = useAuth();
  const cache = useQueryClient();
  const selected = picked ?? saved?.result ?? null;
  const setSelected = (value: string) => {
    setPicked(value);
    setOpenApproval(false);
    if (branch.channel === 'call_script') return;
    void supabase.from('prospect_channel_results').insert({ lead_id: lead.id, channel: branch.channel, result: value, source: 'member', decided_by: user?.id ?? null }).then(({ error }) => {
      if (error) toast.error('Could not save the result');
      else void cache.invalidateQueries({ queryKey: ['prospect-channel-results', lead.id] });
    });
  };
  const Icon = ICONS[branch.channel];
  const stopped = Boolean(lead.contact_stopped_at);
  const stages = channelJourneyStages(lead.id, branch, tasks);
  return <li className="relative min-w-0 pt-6 before:absolute before:left-1/2 before:top-0 before:h-6 before:border-l-2 before:border-border">
    <div className={`min-h-36 rounded-md border px-3 py-3 ${ACCENTS[branch.channel]}`}>
      <h4 className="flex items-center justify-center gap-2 text-sm font-semibold"><Icon className="size-4 shrink-0"/>{CHANNEL_LABEL[branch.channel]}</h4>
      <p className="mt-3 break-words text-center text-xs font-medium text-foreground">{!historyReady ? 'Loading latest activity…' : branch.activity?.status ?? 'No activity recorded'}</p>
      {branch.activity ? <p className="mt-1 text-center text-xs text-muted-foreground">{dateLabel(branch.activity.at)}</p> : null}
      <div className="mt-2 flex justify-center"><Badge variant="outline" className="whitespace-normal text-center">{stopped ? 'Stopped' : !ready ? 'Loading' : branch.blocked ? 'Needs attention' : branch.reminder ? branch.reminder.bucket === 'due' ? 'Due now' : 'Upcoming' : 'No scheduled action'}</Badge></div>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {branch.channel === 'call_script' ? <ProspectCallButton leadId={lead.id} name={lead.full_name} disabled={!callAllowed || stopped} title={callAllowed && !stopped ? undefined : branch.reminder?.reason ?? 'Calling is not currently available'}/> : null}
        {branch.channel === 'email' && !stopped ? <LeadEmailButtons lead={lead} kinds={['funding']}/> : null}
        {branch.channel === 'whatsapp' && !stopped ? <LeadWhatsAppButton lead={lead}/> : null}
        {branch.channel === 'sms' ? <LeadSmsFollowUpButton lead={lead} reminder={branch.reminder}/> : null}
      </div>
    </div>
    {(() => {
      const options = RESULT_OPTIONS[branch.channel];
      const chosen = options.find(option => option.value === selected);
      const current = stages.find(item => !(item.task?.status === 'done' || item.task?.status === 'skipped'));
      const nextAt = stopped ? null : current?.task?.due_at ?? current?.nextAt ?? branch.nextAt ?? (selected === 'awaiting_approval' || openApproval ? lead.follow_up_at : null);
      return <div className="relative mt-6 space-y-2 rounded-md border border-border bg-card px-3 py-3 before:absolute before:left-1/2 before:-top-6 before:h-6 before:border-l-2 before:border-border">
        <Select value={selected ?? ''} onValueChange={setSelected} disabled={stopped}>
          <SelectTrigger aria-label={`Choose ${CHANNEL_LABEL[branch.channel]} result`} className="h-8 text-xs"><SelectValue placeholder="Select result"/></SelectTrigger>
          <SelectContent>{options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
        </Select>
        {saved?.source === 'ai' && !picked ? <p className="text-xs text-muted-foreground">Set automatically from the customer's reply</p> : null}
        {stopped ? <p className="text-xs text-muted-foreground">No further contact</p> : chosen ? <>
          <div><p className="text-xs text-muted-foreground">Next step</p><p className="break-words text-xs font-medium">{chosen.next}</p></div>
          {branch.channel === 'call_script' && picked ? <CallResultForm key={picked} leadId={lead.id} result={picked} onSaved={() => { setOpenApproval(picked === 'awaiting_approval'); setPicked(null); }}/> : chosen.ends ? null : <div><p className="text-xs text-muted-foreground">Next follow-up</p><p className="text-xs font-medium">{dateLabel(nextAt)}</p></div>}
        </> : <p className="text-xs text-muted-foreground">Select a result to see the next step.</p>}
      </div>;
    })()}
    {(selected === 'awaiting_approval' || openApproval) && !stopped ? <div className="mt-3 space-y-2 rounded-md border border-primary/40 bg-card px-3 py-3">
      <p className="text-center text-xs font-semibold">Approval follow-up</p>
      <div className="flex flex-wrap justify-center gap-2">
        <LeadEmailButtons key={openApproval ? 'approval-open' : 'approval-closed'} lead={lead} kinds={['funding']} templateNames={APPROVAL_FOLLOW_UP_TEMPLATES} defaultOpen={openApproval} buttonLabel="Approval email" dialogTitle="Send approval follow-up"/>
        <LeadWhatsAppButton lead={lead} approvalFollowUp buttonLabel="Approval WhatsApp"/>
      </div>
      <p className="text-center text-xs text-muted-foreground">The next unsent approval email is selected for you. Nothing sends until you confirm it.</p>
    </div> : null}
  </li>;
}

export function ProspectFollowUpTree({ lead }: { lead: Reminder['lead'] }) {
  const reminders = useMemberReminders(lead.assigned_to ?? '', 'all', 'all', 0, lead.id);
  const call = useQuery({queryKey:['prospect-call-allowed',lead.id],refetchInterval:30_000,queryFn:async()=>{const result=await supabase.rpc('lead_call_allowed',{p_lead:lead.id});if(result.error)throw result.error;return result.data;}});
  const history = useQuery({
    queryKey: ['prospect-contact-progress', lead.id, 'tree'],
    staleTime: 15_000, refetchInterval: 30_000,
    queryFn: async (): Promise<ChannelActivity[]> => {
      const [calls, email, replies, wa, sms] = await Promise.all([
        supabase.from('call_logs').select('outcome,created_at').eq('lead_id',lead.id).order('created_at',{ascending:false}).limit(1),
        supabase.from('lead_emails').select('sent_at').eq('lead_id',lead.id).order('sent_at',{ascending:false}).limit(1),
        supabase.from('lead_email_replies').select('received_at,classification').eq('lead_id',lead.id).order('received_at',{ascending:false}).limit(1),
        supabase.from('whatsapp_messages').select('state,direction,occurred_at').eq('lead_id',lead.id).order('occurred_at',{ascending:false}).limit(1),
        supabase.from('sms_messages').select('state,direction,occurred_at').eq('lead_id',lead.id).order('occurred_at',{ascending:false}).limit(1),
      ]);
      for (const result of [calls,email,replies,wa,sms]) if (result.error) throw result.error;
      return [
        ...(calls.data ?? []).map(row => ({channel:'call_script' as const,status:readable(row.outcome),at:row.created_at})),
        ...(email.data ?? []).map(row => ({channel:'email' as const,status:'Sent',at:row.sent_at})),
        ...(replies.data ?? []).map(row => ({channel:'email' as const,status:emailReplyOutcome(row.classification).status,at:row.received_at})),
        ...(wa.data ?? []).map(row => ({channel:'whatsapp' as const,status:row.direction === 'inbound' ? 'Customer replied' : readable(row.state),at:row.occurred_at})),
        ...(sms.data ?? []).map(row => ({channel:'sms' as const,status:row.direction === 'inbound' ? 'Customer replied' : readable(row.state),at:row.occurred_at})),
      ];
    },
  });
  const results = useQuery({ queryKey: ['prospect-channel-results', lead.id], refetchInterval: 60_000, queryFn: async () => {
    const r = await supabase.from('prospect_channel_results').select('channel,result,source,decided_at').eq('lead_id', lead.id).order('decided_at', { ascending: false }).limit(40);
    if (r.error) throw r.error;
    const latest: Record<string, { result: string; source: string }> = {};
    for (const row of r.data) latest[row.channel] ??= { result: row.result, source: row.source };
    return latest;
  } });
  const journey = useQuery({
    queryKey: ['prospect-contact-progress', lead.id, 'tree-stages'],
    staleTime: 15_000, refetchInterval: 30_000,
    queryFn: async (): Promise<JourneyTask[]> => {
      const enrolment = await supabase.from('follow_up_enrolments').select('id').eq('lead_id', lead.id).order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (enrolment.error) throw enrolment.error;
      if (!enrolment.data) return [];
      const tasks = await supabase.from('follow_up_tasks').select('lead_id,channel,step,status,due_at,done_at,delivery_state,result_note').eq('lead_id',lead.id).eq('enrolment_id',enrolment.data.id).gte('step',1).lte('step',13).order('step').limit(52);
      if (tasks.error) throw tasks.error;
      return tasks.data;
    },
  });
  const branches = followUpBranches(lead.id, reminders.data?.rows ?? [], history.data ?? []);
  const nextAt = lead.contact_stopped_at ? null : nextProspectFollowUp(branches);
  const approvalSaved = Object.values(results.data ?? {}).some(result => result.result === 'awaiting_approval');
  const ready = !reminders.isPending && !reminders.error && !journey.isPending && !journey.error;
  const error = reminders.error || history.error || journey.error;
  return <section aria-label="Prospect follow-up tree" className="min-w-0 space-y-4 border-y border-border py-5">
    <h3 className="flex items-center gap-2 font-semibold"><GitBranch className="size-4 text-primary"/>Follow-up journey</h3>
    {error ? <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">Could not load the full journey.<Button variant="outline" size="sm" onClick={()=>{void reminders.refetch();void history.refetch();void journey.refetch();}}>Retry</Button></div> : null}
    <div role="region" aria-label="Four-channel journey chart" tabIndex={0} className="max-w-full overflow-x-auto rounded-md border border-border bg-muted/20 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <div className="min-w-[680px]">
        <div className="mx-auto w-80 rounded-md border-2 border-primary/40 bg-primary/5 px-4 py-3 text-center">
          <p className="break-words font-semibold">{lead.full_name}</p>
          <p className="mt-1 text-xs text-muted-foreground">{lead.process ? PRODUCT_LABEL[lead.process] : 'Service not selected'} · {lead.follow_up_direction === 'inbound' ? 'Inbound' : 'Outbound'}</p>
          <p className="mt-2 text-sm">{lead.last_call_outcome ? readable(lead.last_call_outcome) : 'No outcome recorded'}</p>
          {lead.contact_stopped_at ? <Badge variant="destructive" className="mt-2">Contact stopped</Badge> : <p className="mt-2 text-xs"><CalendarClock className="mr-1 inline size-3.5 text-primary"/>{!ready ? 'Checking next follow-up…' : nextAt ? `Next: ${dateLabel(nextAt)}` : 'No unblocked follow-up time scheduled'}</p>}
        </div>
        <div aria-hidden="true" className="mx-auto h-7 w-0 border-l-2 border-border"/>
        <div className="mx-auto w-3/4 border-t-2 border-border"/>
        <ol className="grid grid-cols-4 items-start gap-3">
          {branches.map(branch => <JourneyBranch key={`${lead.id}-${branch.channel}`} lead={lead} branch={branch} tasks={journey.data ?? []} ready={Boolean(ready)} historyReady={!history.isPending && !history.error} callAllowed={Boolean(call.data)} saved={results.data?.[branch.channel]}/>)}
        </ol>
      </div>
    </div>
    {!lead.contact_stopped_at && ready ? <div className="grid gap-2 sm:grid-cols-2">{branches.map(branch => <p key={branch.channel} className="flex items-start gap-2 border-l-2 border-border pl-3 text-xs"><ArrowDown className="size-3.5 shrink-0 text-primary"/><span><span className="font-medium">{CHANNEL_LABEL[branch.channel]} next: </span>{dateLabel(branch.nextAt ?? (approvalSaved && (branch.channel === 'email' || branch.channel === 'whatsapp') ? lead.follow_up_at : null))}{branch.blocked ? ` · ${branch.reminder?.reason ?? 'Needs attention'}` : ''}</span></p>)}</div> : null}
    {lead.follow_up_note ? <p className="whitespace-pre-wrap break-words border-l-2 border-border pl-3 text-sm text-muted-foreground">{lead.follow_up_note}</p> : null}
  </section>;
}
