import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { WarmFlowReplySettings } from '@/components/WarmFlowReplySettings';
import { WarmFlowConcernSettings } from '@/components/WarmFlowConcernSettings';
import { directorConfirmReadiness, setDirectorConfirm } from '@/lib/inbound.functions';

const FIELDS=[['template_name','Template name','text'],['sender_name','Sender name ({{2}})','text'],['language','Language','text'],['start_cap','Day 1 limit','number'],['ramp_step','Increase per day','number'],['max_cap','Daily limit (max)','number'],['no_reply_days','No-reply wait (days)','number'],['error_limit','Pause after errors in a row','number']] as const;
const STATES=['queued','sent','delivered','read','confirmed','declined','other_reply','opted_out','no_reply','not_on_whatsapp','blocked','failed'] as const;

export function DirectorConfirmSettings(){
  const qc=useQueryClient();const check=useServerFn(directorConfirmReadiness);const set=useServerFn(setDirectorConfirm);
  const settings=useQuery({queryKey:['director','settings'],queryFn:async()=>{const r=await supabase.from('director_confirm_settings').select('*').eq('id',1).single();if(r.error)throw r.error;return r.data;}});
  const ready=useQuery({queryKey:['director','ready'],queryFn:()=>check()});
  const counts=useQuery({queryKey:['director','counts'],queryFn:async()=>Object.fromEntries(await Promise.all(STATES.map(async s=>{const r=await supabase.from('director_confirmations').select('id',{head:true,count:'exact'}).eq('state',s);return [s,r.count??0] as const;})))});
  const [form,setForm]=useState<Record<string,unknown>>({});useEffect(()=>{if(settings.data)setForm(settings.data);},[settings.data]);
  const s=settings.data;if(!s)return null;
  const allReady=!!ready.data?.every(i=>i.ok);
  const refresh=()=>void qc.invalidateQueries({queryKey:['director']});
  return <section className="space-y-3 border-y py-4">
    <div className="flex flex-wrap items-center gap-3"><h2 className="text-lg font-semibold">Warm Flow director confirmation WhatsApp</h2><Badge variant={s.enabled?'default':'outline'}>{s.enabled?'ON':'OFF'}</Badge>{s.paused_reason&&<Badge variant="destructive">Paused: {s.paused_reason}</Badge>}
      <Switch aria-label="Warm Flow director confirmation WhatsApp" checked={s.enabled} disabled={!s.enabled&&!allReady} onCheckedChange={async v=>{if(v&&!confirm('Turn on director-confirmation WhatsApp? One approved template will be sent from the inbound number to new Warm Flow leads, within the daily limit and send window.'))return;try{await set({data:{on:v}});toast.success(v?'Turned on':'Turned off');refresh();}catch(e){toast.error(e instanceof Error?e.message:'Could not change');}}}/></div>
    <p className="text-sm text-muted-foreground">Sent once per phone number and company, only from the inbound number, inside the inbound send window. “Yes, I'm a director” moves the lead to inbound Account opening and sends it to a live caller; “No”, no reply or not on WhatsApp keeps it outbound; opt-out wording stops all contact. Turning it back on clears a pause.</p>
    <ul className="space-y-1 text-sm">{ready.data?.map(i=><li key={i.key} className="flex gap-2"><span className={i.ok?'text-success':'text-destructive'}>{i.ok?'✓':'✗'}</span><span className="font-medium">{i.label}</span><span className="text-muted-foreground">· {i.detail}</span></li>)}</ul>
    <div className="grid gap-3 sm:grid-cols-4">{FIELDS.map(([k,l,t])=><div key={k}><Label htmlFor={`dc-${k}`}>{l}</Label><Input id={`dc-${k}`} type={t} value={String(form[k]??'')} onChange={e=>setForm({...form,[k]:t==='number'?Number(e.target.value):e.target.value})}/></div>)}</div>
    <Button onClick={async()=>{const patch=Object.fromEntries(FIELDS.map(([k])=>[k,form[k]]));const r=await supabase.from('director_confirm_settings').update(patch as never).eq('id',1);if(r.error)toast.error(r.error.message);else{toast.success('Saved');refresh();}}}>Save director confirmation settings</Button>
    <div className="flex flex-wrap gap-2 text-sm">{STATES.map(k=><span key={k} className="rounded border px-2 py-1">{k.replaceAll('_',' ')}: <strong>{counts.data?.[k]??0}</strong></span>)}</div>
    <WarmFlowConcernSettings/>
    <WarmFlowReplySettings/>
  </section>;
}
