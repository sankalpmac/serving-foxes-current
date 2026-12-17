import { emailReplyOutcome } from '@/lib/email-reply-screening';
import { useQuery } from '@tanstack/react-query';
import { Mail, MessageSquare, Phone, CalendarClock } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
import { PRODUCT_LABEL } from '@/lib/follow-up-engine';
import { ContactPreferenceButton } from '@/components/ContactPreferenceButton';
import { useAuth } from '@/hooks/useAuth';

export function ProspectContactProgress({ leadId, appointment, attempts }: { leadId: string; appointment: string | null; attempts: number }) {
  const {isAdmin}=useAuth();
  const {data:leadProcess}=useQuery({queryKey:['follow-up','process',leadId],queryFn:async()=>{const r=await supabase.from('leads').select('process,follow_up_direction').eq('id',leadId).single();if(r.error)throw r.error;return r.data;}});
  const history=useQuery({queryKey:['prospect-contact-progress',leadId,isAdmin],refetchInterval:15000,queryFn:async()=>{
    const [email,wa,calls,funding,sequence,sms,smsRun,replies,lemlist]=await Promise.all([
      supabase.from('lead_emails').select('id,subject,body,sent_at').eq('lead_id',leadId).order('sent_at',{ascending:false}).limit(20),
      supabase.from('whatsapp_messages').select('id,body,direction,state,occurred_at').eq('lead_id',leadId).order('occurred_at',{ascending:false}).limit(20),
      supabase.from('call_logs').select('id,outcome,notes,created_at').eq('lead_id',leadId).order('created_at',{ascending:false}).limit(20),
      supabase.from('funding_sequence_runs').select('state,next_step,due_at,last_error').eq('lead_id',leadId).order('started_at',{ascending:false}).limit(1),
      supabase.from('whatsapp_sequence_runs').select('state,next_step,due_at,last_error').eq('lead_id',leadId).order('started_at',{ascending:false}).limit(1),
      supabase.from('sms_messages').select('id,body,direction,state,occurred_at').eq('lead_id',leadId).order('occurred_at',{ascending:false}).limit(20),
      supabase.from('sms_sequence_runs').select('state,next_step,due_at,last_error').eq('lead_id',leadId).order('created_at',{ascending:false}).limit(1),
      supabase.from('lead_email_replies').select('id,subject,body,received_at,classification').eq('lead_id',leadId).order('received_at',{ascending:false}).limit(20),
      supabase.from('lemlist_replies').select('id,subject,body,received_at').eq('lead_id',leadId).order('received_at',{ascending:false}).limit(20),
    ]);
    for(const r of [email,wa,calls,funding,sequence,sms,smsRun,replies,lemlist])if(r.error)throw r.error;
    const actionable=['positive','amber'].includes(replies.data?.[0]?.classification??'');
    return {entries:[...[...(replies.data??[]),...(lemlist.data??[])].map(e=>({id:e.id,channel:'Email',title:'classification' in e && e.classification==='bounce' ? `Bounced${e.subject ? ` · ${e.subject}` : ''}` : e.subject??'Customer reply',body:e.body??'',status:'classification' in e&&typeof e.classification==='string'?(e.classification==='positive'?'Positive':e.classification==='amber'?'Needs review':emailReplyOutcome(e.classification).status):'Received',at:e.received_at})),...(isAdmin||actionable?email.data??[]:[]).map(e=>({id:e.id,channel:'Email',title:e.subject,body:e.body,status:'Sent',at:e.sent_at})),...(wa.data??[]).map(e=>({id:e.id,channel:'WhatsApp',title:e.direction==='inbound'?'Customer reply':'WhatsApp message',body:e.body,status:e.direction==='inbound'?'Received':e.state,at:e.occurred_at})),...(sms.data??[]).map(e=>({id:e.id,channel:'SMS',title:e.direction==='inbound'?'Customer reply':'SMS message',body:e.body,status:e.direction==='inbound'?'Received':e.state,at:e.occurred_at})),...(calls.data??[]).map(e=>({id:e.id,channel:'Call',title:e.outcome,body:e.notes??'',status:'Logged',at:e.created_at}))].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,30),runs:[...(funding.data??[]).map(r=>({...r,channel:'Funding email',step:r.next_step})),...(sequence.data??[]).map(r=>({...r,channel:'WhatsApp',step:r.next_step+1})),...(smsRun.data??[]).map(r=>({...r,channel:'SMS',step:r.next_step+1}))]};
  }});
  return <div className="space-y-5 border-b border-border pb-5">
    <div className="grid gap-6"><div className="space-y-3"><h3 className="text-sm font-semibold">Contact history</h3>{history.error?<p role="alert" className="text-sm text-destructive">{history.error.message}</p>:null}{history.isPending?<p className="text-sm text-muted-foreground">Loading history…</p>:null}
      <div className="max-h-80 space-y-3 overflow-y-auto">{history.data?.entries.map(e=><details key={`${e.channel}-${e.id}`} className="border-b border-border pb-3"><summary className="cursor-pointer list-none"><div className="flex items-start gap-2">{e.channel==='Call'?<Phone className="mt-1 size-4 shrink-0"/>:e.channel==='Email'?<Mail className="mt-1 size-4 shrink-0"/>:<MessageSquare className="mt-1 size-4 shrink-0"/>}<div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{e.title}</p><p className="text-xs text-muted-foreground">{e.channel} · {e.status} · {leadProcess?.process?PRODUCT_LABEL[leadProcess.process]:'Not assigned'} · {new Date(e.at).toLocaleString()}</p></div></div></summary><p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{e.body||'No notes recorded'}</p></details>)}</div>
      {!history.isPending&&!history.data?.entries.length?<p className="text-sm text-muted-foreground">No messages or call outcomes recorded yet.</p>:null}
    </div></div>
  </div>;
}