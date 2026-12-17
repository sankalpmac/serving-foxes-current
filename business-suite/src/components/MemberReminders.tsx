import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Bell, CalendarClock, Mail, MessageCircle, Phone, Send, ChevronLeft, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useMemberReminders } from '@/hooks/useMemberReminders';
import { useAuth } from '@/hooks/useAuth';
import { useEmailEditAccess } from '@/hooks/useEmailEditAccess';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { previewSmsReminder, sendSmsReminder } from '@/lib/sms-followups.functions';
import { supabase } from '@/integrations/supabase/client';
import { groupReminderProspects, remindersAllowed, canViewAllReminders, reminderTime, reminderPeriodDates, type Reminder, type ReminderBucket, type ReminderPeriod, type ReminderListKind } from '@/lib/member-reminders';
import { CHANNEL_LABEL, type Channel } from '@/lib/follow-up-engine';
import { previewFollowUp, sendFollowUp } from '@/lib/follow-up-engine.functions';
import { LeadEmailButtons } from './LeadEmailButtons';
import { LeadWhatsAppButton } from './LeadWhatsAppButton';
import { LeadContactsButton } from './LeadContactsButton';
import { ProspectContactProgress } from './ProspectContactProgress';
import { EscalateFollowUp } from './EscalateFollowUp';
import { FollowUpSection } from './FollowUpSection';
import { LeadTimelineSheet } from './LeadTimelineSheet';
import { ProspectFollowUpTree } from './ProspectFollowUpTree';
import { FinishProspectConversation } from './FinishProspectConversation';
import { FollowUpReplies } from './FollowUpReplies';

const ICONS = { email: Mail, whatsapp: MessageCircle, sms: Send, call_script: Phone };
const BUCKETS = [['due','Due now'],['upcoming','Upcoming'],['blocked','Needs attention'],['all','All']] as const;

export function MemberReminders({ member, leadId, prospectIds, listKind, periodSelect = false, allowEscalation = false, onMemberChange }: { member: string; leadId?: string; prospectIds?: readonly string[]; listKind?: ReminderListKind; periodSelect?: boolean; allowEscalation?: boolean; onMemberChange?: ((member: string) => void) | undefined }) {
  const { user, role, isAdmin } = useAuth();
  const {data:canEdit=false}=useEmailEditAccess();
  const [edited,setEdited]=useState(false);
  const [smsDraft,setSmsDraft]=useState<{id:string;body:string}|null>(null);
  const previewSms=useServerFn(previewSmsReminder);
  const sendSms=useServerFn(sendSmsReminder);
  const [bucket, setBucket] = useState<ReminderBucket>('all');
  const [search, setSearch] = useState('');
  const [history, setHistory] = useState<Reminder['lead'] | null>(null);
  const [period, setPeriod] = useState<ReminderPeriod>('all');
  const [channel, setChannel] = useState<Channel | 'all'>('all');
  const [page, setPage] = useState(0);
  const [everyone, setEveryone] = useState(false);
  const [selectedMember, setSelectedMember] = useState<string | null>(null);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selected, setSelected] = useState<Reminder | null>(null);
  const [replyProspectId, setReplyProspectId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<{ id: string; subject: string; body: string; templateId: string; leadName: string; channel: string } | null>(null);
  const canSeeEveryone = canViewAllReminders(role, isAdmin);
  const canSelectMember = canSeeEveryone && !leadId && !prospectIds && !listKind;
  const followUpMember = canSelectMember ? selectedMember ?? member : member;
  const members = useQuery({
    queryKey: ['follow-up-members'], enabled: canSelectMember,
    queryFn: async () => {
      const rows: { id: string; full_name: string | null; email: string }[] = [];
      let after: string | undefined;
      for (;;) {
        let request = supabase.from('profiles').select('id,full_name,email').eq('status','approved').order('id').limit(500);
        if (after) request = request.gt('id', after);
        const result = await request;
        if (result.error) throw result.error;
        rows.push(...result.data);
        if (result.data.length < 500) break;
        const last = result.data.at(-1);
        if (!last) break;
        after = last.id;
      }
      return rows.sort((a,b) => (a.full_name || a.email).localeCompare(b.full_name || b.email));
    },
  });
  const showEveryone = canSeeEveryone && !leadId && !prospectIds && !listKind && everyone;
  const dates = fromDate || toDate ? {from:fromDate,to:toDate} : reminderPeriodDates(period,new Date().toISOString());
  const query = useMemberReminders(followUpMember,bucket,channel,page,leadId,showEveryone,dates,{search,...(prospectIds ? {prospectIds} : {}),...(listKind?{kind:listKind}:{})});
  const preview = useServerFn(previewFollowUp);
  const send = useServerFn(sendFollowUp);
  const qc = useQueryClient();
  const prospects = groupReminderProspects(query.data?.rows ?? []);
  const selectedIndex = prospects.findIndex(prospect => prospect.lead_id === selected?.lead_id);
  const openAdjacent = (offset: number) => {
    const first = prospects[selectedIndex + offset]?.reminders[0];
    if (first) setSelected(first);
  };
  if (!remindersAllowed(user?.id,member,isAdmin,role)) return null;
  return <section className="space-y-4" aria-label="Follow-ups">
    <div className="flex flex-wrap items-center gap-3">
      <h2 className="mr-auto flex items-center gap-2 text-base font-semibold"><Bell className="size-4 text-primary" />{leadId ? 'Next conversations' : 'Follow-ups'}</h2>
      {periodSelect?<Select value={period} onValueChange={value=>{setPeriod(value as ReminderPeriod);setFromDate('');setToDate('');setBucket('all');setPage(0);}}><SelectTrigger className="h-8 w-32 text-xs" aria-label="Follow-up period"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All time</SelectItem><SelectItem value="day">Daily</SelectItem><SelectItem value="week">Weekly</SelectItem><SelectItem value="month">Monthly</SelectItem></SelectContent></Select>:null}
      {canSelectMember?<Select value={showEveryone?'everyone':followUpMember} onValueChange={value=>{setEveryone(value==='everyone');if(value!=='everyone'){setSelectedMember(value);onMemberChange?.(value);}setPage(0);setSelected(null);setHistory(null);}}><SelectTrigger className="w-full sm:w-56" aria-label="Follow-up member"><SelectValue placeholder="Choose a member"/></SelectTrigger><SelectContent><SelectItem value="everyone">Everyone</SelectItem>{members.data?.map(person=><SelectItem key={person.id} value={person.id}>{person.id===user?.id?`My follow-ups · ${person.full_name||person.email}`:person.full_name||person.email}</SelectItem>)}</SelectContent></Select>:null}
      <Select value={channel} onValueChange={value => {setChannel(value as Channel | 'all');setPage(0);}}>
        <SelectTrigger className="w-44" aria-label="Follow-up channel"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="all">All channels</SelectItem>{Object.entries(CHANNEL_LABEL).map(([key,label]) => <SelectItem key={key} value={key}>{label} ({query.data?.channels[key as Channel] ?? 0})</SelectItem>)}</SelectContent>
      </Select>
    </div>
    {!leadId&&!listKind&&!prospectIds?<FollowUpReplies key={`${followUpMember}-${showEveryone}`} member={followUpMember} everyone={showEveryone} onOpenProspect={setReplyProspectId}/>:null}
    {canSelectMember&&members.error?<div role="alert" className="flex items-center gap-2 text-sm text-destructive">Could not load members.<Button size="sm" variant="outline" onClick={()=>void members.refetch()}>Retry</Button></div>:null}
    {!leadId?<Input aria-label="Search follow-up prospects" placeholder="Search prospects…" value={search} onChange={event=>{setSearch(event.target.value);setPage(0);}} className="w-full sm:max-w-sm"/>:null}
    {!leadId&&!periodSelect&&!prospectIds?<div className="flex flex-wrap items-end gap-3"><Label className="space-y-1.5">From date<Input type="date" aria-label="Follow-ups from date" value={fromDate} max={toDate||undefined} onChange={event=>{setFromDate(event.target.value);setPage(0);}} className="w-40"/></Label><Label className="space-y-1.5">To date<Input type="date" aria-label="Follow-ups to date" value={toDate} min={fromDate||undefined} onChange={event=>{setToDate(event.target.value);setPage(0);}} className="w-40"/></Label>{fromDate||toDate?<Button size="sm" variant="outline" onClick={()=>{setFromDate('');setToDate('');setPage(0);}}>Clear dates</Button>:null}{fromDate&&toDate&&fromDate>toDate?<p role="alert" className="text-sm text-destructive">Choose an end date on or after the start date.</p>:null}</div>:null}
    <div className="flex flex-wrap gap-2">{BUCKETS.map(([key,label]) => <Button key={key} size="sm" variant={bucket===key?'default':'outline'} onClick={() => {setBucket(key);setPage(0);}}>{label}<span className="tabular-nums">{query.data?.counts[key] ?? 0}</span></Button>)}</div>
    {query.error ? <p role="alert" className="text-sm text-destructive">{query.error.message}</p> : query.isPending ? <p className="text-sm text-muted-foreground">Loading follow-ups…</p> : !query.data?.rows.length ? <div className="border-y border-border py-8 text-center"><CalendarClock className="mx-auto mb-2 size-6 text-primary" /><p className="text-sm text-muted-foreground">No follow-ups waiting in this view.</p></div> :
      <div className="divide-y divide-border border-y border-border">{groupReminderProspects(query.data.rows).map(prospect => <div key={prospect.lead_id} className="space-y-3 py-4">
        <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:flex-wrap">
          <div className="min-w-0 flex-1"><LeadContactsButton lead={prospect.lead}/>{!leadId?<Button variant="link" className="h-auto max-w-full justify-start whitespace-normal p-0 text-left font-medium" onClick={()=>{const first=prospect.reminders[0];if(first)setSelected(first);}}>{prospect.lead.full_name}</Button>:<p className="break-words font-medium">{prospect.lead.full_name}</p>}{prospect.lead.company&&prospect.lead.company!==prospect.lead.full_name?<p className="break-words text-sm text-muted-foreground">{prospect.lead.company}</p>:null}
          {showEveryone?<p className="mt-1 text-xs text-muted-foreground">Assigned to {prospect.reminders[0]?.member_name??'Team member'}</p>:null}
          </div>
          {!leadId?<div className="flex flex-wrap gap-2">{allowEscalation?<EscalateFollowUp lead={prospect.lead}/>:null}<Button size="sm" variant="outline" onClick={()=>{const first=prospect.reminders[0];if(first)setSelected(first);}}>Open prospect</Button></div>:null}
        </div>
        {leadId?<div className="space-y-3">{prospect.reminders.map(reminder => {
        const Icon = ICONS[reminder.channel];
        return <div key={reminder.channel} className="flex flex-wrap items-start gap-3 border-l-2 border-border pl-3">
          <Icon className="mt-1 size-5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1 basis-[calc(100%-2rem)] space-y-1 sm:basis-0">
            <p className="text-sm">{CHANNEL_LABEL[reminder.channel]}{reminder.channel==='call_script'?` · ${reminder.lead.last_call_outcome==='interested'?'Interested prospect':reminder.lead.last_call_outcome==='callback'?'Callback':'Follow-up'}`:isAdmin?` · ${reminder.title.replace(/^Step\s+\d+\s*[·:—-]?\s*/i,'')}`:reminder.channel==='email'?' · Customer reply':' follow-up'}</p>
            <p className="text-xs text-muted-foreground">{reminderTime(reminder.due_at)} UK{reminder.last_contact_at ? ` · Last ${CHANNEL_LABEL[reminder.channel].toLowerCase()}: ${reminderTime(reminder.last_contact_at)}` : ''}</p>
            {reminder.reason ? <p className="break-words text-xs text-warning">{reminder.reason}</p> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2 pl-8 sm:pl-0">
            <Badge variant="outline">{reminder.bucket==='blocked'?'Needs attention':reminder.bucket==='due'?'Due now':'Upcoming'}</Badge>
            {reminder.channel==='call_script' ? ['Calling paused pending Admin approval','Contact details need updating'].includes(reminder.reason??'')?<Button size="sm" disabled><Phone className="size-3.5"/>Log call</Button>:<Button asChild size="sm"><Link to="/marketing" search={{logCall:reminder.lead_id}}><Phone className="size-3.5" />Log call</Link></Button> : reminder.channel==='whatsapp' ? <LeadWhatsAppButton lead={reminder.lead}/> : isAdmin&&reminder.task_id ? <Button size="sm" variant="outline" disabled={busy || reminder.bucket!=='due'} onClick={async () => {
              if (!reminder.task_id) return; setBusy(true);
              try {setDraft({id:reminder.task_id,...await preview({data:{id:reminder.task_id}})});setEdited(false);} catch(error) {toast.error(error instanceof Error?error.message:'Preview unavailable');} finally {setBusy(false);}
            }}>Review {CHANNEL_LABEL[reminder.channel]}</Button> : null}
            {reminder.channel==='email'&&!leadId?<Button size="sm" variant="outline" onClick={()=>setHistory(reminder.lead)}>Read reply</Button>:null}
            {reminder.channel==='sms'&&!reminder.task_id&&reminder.bucket==='due'?<Button size="sm" variant="outline" disabled={busy} onClick={async()=>{setBusy(true);try{setSmsDraft(await previewSms({data:{leadId:reminder.lead_id}}));}catch(error){toast.error(error instanceof Error?error.message:'SMS preview unavailable');}finally{setBusy(false);}}}>Review SMS</Button>:null}
          </div>
        </div>;
      })}</div>:null}
      </div>)}</div>}
    {(query.data?.total ?? 0)>50 || page>0 ? <div className="flex items-center justify-end gap-2"><Button size="sm" variant="outline" disabled={page===0} onClick={() => setPage(page-1)}>Previous</Button><span className="text-xs">{page*50+1}–{Math.min((page+1)*50,query.data?.total??0)} of {query.data?.total??0}</span><Button size="sm" variant="outline" disabled={(page+1)*50>=(query.data?.total??0)} onClick={() => setPage(page+1)}>Next</Button></div> : null}
    <Sheet open={Boolean(selected)} onOpenChange={open => !open && setSelected(null)}><SheetContent className="w-full overflow-y-auto sm:max-w-5xl"><SheetHeader><SheetTitle>{query.data?.rows.find(row=>row.lead_id===selected?.lead_id)?.lead.full_name??selected?.lead.full_name}</SheetTitle><SheetDescription>{selected?.lead.company} · {selected?.lead.phone}</SheetDescription>{selected?<div className="flex flex-wrap items-center gap-2"><Button size="sm" variant="outline" onClick={()=>setHistory(query.data?.rows.find(row=>row.lead_id===selected.lead_id)?.lead??selected.lead)}>View history</Button><div className="ml-auto flex items-center gap-2"><Button size="icon" variant="outline" aria-label="Previous prospect" title="Previous prospect" disabled={selectedIndex<=0} onClick={()=>openAdjacent(-1)}><ChevronLeft className="size-4"/></Button><span className="text-xs text-muted-foreground">{selectedIndex>=0?`${selectedIndex+1} / ${prospects.length}`:'Selected prospect'}</span><Button size="icon" variant="outline" aria-label="Next prospect" title="Next prospect" disabled={selectedIndex<0||selectedIndex>=prospects.length-1} onClick={()=>openAdjacent(1)}><ChevronRight className="size-4"/></Button></div></div>:null}</SheetHeader>{selected ? <ReminderLeadPanel key={selected.lead_id} leadId={selected.lead_id} /> : null}</SheetContent></Sheet>
    <Sheet open={Boolean(replyProspectId)} onOpenChange={open=>!open&&setReplyProspectId(null)}><SheetContent className="w-full overflow-y-auto sm:max-w-5xl"><SheetHeader><SheetTitle>Prospect follow-up</SheetTitle><SheetDescription>Replies and next conversation</SheetDescription></SheetHeader>{replyProspectId?<ReminderLeadPanel key={replyProspectId} leadId={replyProspectId}/>:null}</SheetContent></Sheet>
    <LeadTimelineSheet lead={history} onClose={()=>setHistory(null)}/>
    <Dialog open={Boolean(draft)} onOpenChange={open => !open && !busy && setDraft(null)}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{draft ? CHANNEL_LABEL[draft.channel as Channel] : 'Message'} · {draft?.leadName}</DialogTitle><DialogDescription>{draft?.channel==='whatsapp'?'Approved WhatsApp message':'Message preview'}</DialogDescription></DialogHeader>{draft?.channel==='email'?<div className="space-y-1.5"><Label htmlFor="reminder-subject">Subject</Label><Input id="reminder-subject" value={draft.subject} disabled={!canEdit||busy} onChange={event=>{setDraft({...draft,subject:event.target.value});setEdited(true);}}/></div>:null}<div className="space-y-1.5"><Label htmlFor="reminder-message">Message</Label><Textarea id="reminder-message" rows={10} value={draft?.body??''} disabled={!canEdit||busy||draft?.channel==='whatsapp'} onChange={event=>{if(!draft)return;setDraft({...draft,body:event.target.value});setEdited(true);}}/></div><Button disabled={busy} onClick={async () => {
      if (!draft) return;setBusy(true);
      try {const result=await send({data:{id:draft.id,templateId:draft.templateId,...(edited?{draft:{subject:draft.subject,body:draft.body}}:{})}});toast.success(result.sent?'Message submitted':'Nothing sent; check this reminder');setDraft(null);void qc.invalidateQueries({queryKey:['member-reminders']});void qc.invalidateQueries({queryKey:['follow-up']});void qc.invalidateQueries({queryKey:['prospect-contact-progress']});} catch(error) {toast.error(error instanceof Error?error.message:'Nothing sent');} finally {setBusy(false);}
    }}><Send className="size-4" />Confirm and send</Button></DialogContent></Dialog>
    <Dialog open={Boolean(smsDraft)} onOpenChange={open=>!open&&!busy&&setSmsDraft(null)}><DialogContent><DialogHeader><DialogTitle>SMS follow-up</DialogTitle><DialogDescription>Scheduled message</DialogDescription></DialogHeader><Label htmlFor="sms-reminder-message">Message</Label><Textarea id="sms-reminder-message" rows={6} value={smsDraft?.body??''} disabled={busy||!canEdit} onChange={event=>{if(smsDraft)setSmsDraft({...smsDraft,body:event.target.value});}}/><Button disabled={busy} onClick={async()=>{if(!smsDraft)return;setBusy(true);try{await sendSms({data:{runId:smsDraft.id,body:smsDraft.body}});toast.success('SMS submitted');setSmsDraft(null);void qc.invalidateQueries({queryKey:['member-reminders']});void qc.invalidateQueries({queryKey:['prospect-contact-progress']});}catch(error){toast.error(error instanceof Error?error.message:'Nothing sent');}finally{setBusy(false);}}}><Send className="size-4"/>Confirm and send</Button></DialogContent></Dialog>
  </section>;
}

export function ReminderLeadPanel({leadId}:{leadId:string}) {
  const { user, role, isAdmin }=useAuth();
  const reply=useQuery({queryKey:['prospect-actionable-email-reply',leadId],refetchInterval:30000,queryFn:async()=>{const r=await supabase.from('lead_email_replies').select('classification').eq('lead_id',leadId).order('received_at',{ascending:false}).order('id',{ascending:false}).limit(1).maybeSingle();if(r.error)throw r.error;return r.data;}});
  const call=useQuery({queryKey:['prospect-call-allowed',leadId],refetchInterval:30000,queryFn:async()=>{const r=await supabase.rpc('lead_call_allowed',{p_lead:leadId});if(r.error)throw r.error;return r.data;}});
  const {data:lead,error}=useQuery({queryKey:['reminder-lead',leadId],queryFn:async()=>{const r=await supabase.from('leads').select('*').eq('id',leadId).single();if(r.error)throw r.error;return r.data;}});
  if(error)return <p role="alert" className="text-sm text-destructive">{error.message}</p>;
  if(!lead)return <p className="text-sm text-muted-foreground">Loading prospect…</p>;
  if(!lead.assigned_to || !remindersAllowed(user?.id,lead.assigned_to,isAdmin,role))return null;
  return <div className="space-y-6 py-4">
    <p className="text-sm"><span className="text-muted-foreground">Last call: </span><span className="font-medium">{lead.last_called_at?`${reminderTime(lead.last_called_at)} UK`:'Not called yet'}</span></p>
    <p className="text-sm"><span className="text-muted-foreground">Website: </span>{lead.website?<a href={/^https?:\/\//i.test(lead.website)?lead.website:`https://${lead.website}`} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">{lead.website.replace(/^https?:\/\//i,'')}</a>:<span className="font-medium">Not saved</span>}</p>
    <ProspectFollowUpTree lead={lead}/>
    <FollowUpSection leadId={leadId}/>
    <div className="flex flex-wrap gap-2">{isAdmin||['positive','amber'].includes(reply.data?.classification??'')?<LeadEmailButtons lead={lead} />:null}<LeadWhatsAppButton lead={lead} />{call.data?<Button asChild size="sm" variant="outline"><Link to="/marketing" search={{logCall:leadId}}><Phone className="size-3.5" />Log call</Link></Button>:null}</div>
    <MemberReminders member={lead.assigned_to} leadId={leadId} />
    <FinishProspectConversation leadId={leadId} outcome={lead.last_call_outcome}/>
    <ProspectContactProgress leadId={leadId} appointment={lead.follow_up_at} attempts={lead.follow_up_attempts} />
  </div>;
}

/** Same channel list inside canonical prospect history, scoped to its owner. */
export function LeadReminderList({leadId}:{leadId:string}) {
  const {user,role,isAdmin}=useAuth();
  const {data:lead}=useQuery({queryKey:['reminder-lead',leadId],queryFn:async()=>{const r=await supabase.from('leads').select('*').eq('id',leadId).single();if(r.error)throw r.error;return r.data;}});
  if(!lead?.assigned_to || !remindersAllowed(user?.id,lead.assigned_to,isAdmin,role) || lead.contact_stopped_at)return null;
  return <MemberReminders member={lead.assigned_to} leadId={leadId}/>;
}