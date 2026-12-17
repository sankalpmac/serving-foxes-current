import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DateTime } from 'luxon';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { smsAgreementTime } from '@/lib/sms-consent-time';
export function LeadSmsConsent({leadId}:{leadId:string}){
 const [open,setOpen]=useState(false);const [note,setNote]=useState('');const [agreed,setAgreed]=useState('');const [busy,setBusy]=useState(false);const qc=useQueryClient();
 const saved=useQuery({queryKey:['lead-sms-consent',leadId],enabled:open,queryFn:async()=>{const r=await supabase.from('sms_sequence_runs').select('consent_at,consent_agreed_at,consent_note').eq('lead_id',leadId).maybeSingle();if(r.error)throw r.error;return r.data;}});
 const agreedAt=smsAgreementTime(agreed);
 const displayTime=(time:string)=>DateTime.fromISO(time).setZone('Europe/London').toFormat('d LLL yyyy · HH:mm');
 return <div className="space-y-2"><Button size="sm" variant="outline" disabled={busy} onClick={()=>setOpen(!open)}>Record SMS consent</Button>{open&&<>
 {saved.data?<div className="space-y-1 border-l-2 border-border pl-3 text-sm"><p>Customer agreed: {saved.data.consent_agreed_at?`${displayTime(saved.data.consent_agreed_at)} UK`:'Time not previously recorded'}</p><p className="text-muted-foreground">Recorded: {displayTime(saved.data.consent_at)} UK</p><p className="break-words">{saved.data.consent_note}</p></div>:null}
 {saved.error?<p role="alert" className="text-sm text-destructive">{saved.error.message}</p>:null}
 <Label htmlFor={`lead-sms-time-${leadId}`}>When the customer agreed (UK time)</Label><Input className="min-w-0 max-w-full" type="datetime-local" id={`lead-sms-time-${leadId}`} value={agreed} disabled={busy} onChange={e=>setAgreed(e.target.value)}/>
 <Label htmlFor={`lead-sms-evidence-${leadId}`}>How the customer explicitly agreed</Label><Input id={`lead-sms-evidence-${leadId}`} value={note} disabled={busy} maxLength={1000} onChange={e=>setNote(e.target.value)} placeholder="On the call, customer agreed to SMS follow-ups"/>
 <Button size="sm" disabled={busy||note.trim().length<10||!agreedAt} onClick={async()=>{if(!agreedAt)return;setBusy(true);try{const r=await supabase.rpc('follow_up_lead_sms_consent_timed',{p_lead:leadId,p_note:note,p_agreed_at:agreedAt});if(r.error)throw r.error;toast.success('Agreement time and evidence saved. Nothing sent.');setOpen(false);setNote('');setAgreed('');void qc.invalidateQueries({queryKey:['lead-sms-consent',leadId]});void qc.invalidateQueries({queryKey:['follow-up']});void qc.invalidateQueries({queryKey:['member-reminders']});void qc.invalidateQueries({queryKey:['prospect-contact-progress']});}catch(e){toast.error(e instanceof Error?e.message:'Could not record consent.');}finally{setBusy(false);}}}>{busy?'Saving…':'Confirm explicit consent'}</Button></>}</div>;
}