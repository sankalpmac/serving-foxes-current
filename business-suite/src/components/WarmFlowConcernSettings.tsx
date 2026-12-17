import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { BUTTON_TITLE_MAX, CONCERN_KEY, concernButtonsError, promiseWarnings, type WarmFlowButton } from '@/lib/director-confirm';

const BUTTON_LABEL:Record<string,string>={concern_energy:'Energy process',concern_bank:'Account opening',concern_funding:'Funding process'};

/** Admin → Inbound → Warm Flow messages: the automatic second message after "Yes, I'm a director". */
export function WarmFlowConcernSettings(){
  const qc=useQueryClient();
  const msg=useQuery({queryKey:['director','message',CONCERN_KEY],queryFn:async()=>{const r=await supabase.from('warm_flow_messages').select('*').eq('key',CONCERN_KEY).single();if(r.error)throw r.error;return {...r.data,buttons:r.data.buttons as unknown as WarmFlowButton[]};}});
  const set=useQuery({queryKey:['director','settings'],queryFn:async()=>{const r=await supabase.from('director_confirm_settings').select('*').eq('id',1).single();if(r.error)throw r.error;return r.data;}});
  const [body,setBody]=useState('');const [buttons,setButtons]=useState<WarmFlowButton[]>([]);const [wait,setWait]=useState(180);const [days,setDays]=useState(2);
  useEffect(()=>{if(msg.data){setBody(msg.data.body);setButtons(msg.data.buttons);}},[msg.data]);
  useEffect(()=>{if(set.data){setWait(set.data.concern_wait_seconds);setDays(set.data.concern_no_reply_days);}},[set.data]);
  if(!msg.data||!set.data)return null;
  const err=concernButtonsError(buttons.map(b=>b.title));
  const refresh=()=>void qc.invalidateQueries({queryKey:['director']});
  const save=async()=>{const a=await supabase.from('warm_flow_messages').update({body,buttons:buttons as never}).eq('key',CONCERN_KEY);const b=await supabase.from('director_confirm_settings').update({concern_wait_seconds:wait,concern_no_reply_days:days}).eq('id',1);const e=a.error??b.error;if(e)toast.error(e.message);else{toast.success('Saved');refresh();}};
  return <section className="space-y-3 border-b py-4">
    <div className="flex flex-wrap items-center gap-3"><h2 className="text-lg font-semibold">Warm Flow messages · {CONCERN_KEY}</h2><Badge variant={msg.data.active?'default':'outline'}>{msg.data.active?'Active':'Not active'}</Badge>
      <Switch aria-label="Message active" checked={msg.data.active} onCheckedChange={async v=>{const r=await supabase.from('warm_flow_messages').update({active:v}).eq('key',CONCERN_KEY);if(r.error)toast.error(r.error.message);else refresh();}}/></div>
    <p className="text-sm text-muted-foreground">Sent automatically within seconds of “Yes, I'm a director”, once per lead, when the director confirmation switch above is ON and the inbound number is connected. Not sent if the 24-hour window is closed, the number is paused or the lead has opted out.</p>
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-3">
        <div><Label htmlFor="cq-body">Message</Label><Textarea id="cq-body" rows={4} maxLength={1024} value={body} onChange={e=>setBody(e.target.value)}/></div>
        {buttons.map((b,i)=><div key={b.id}><Label htmlFor={`cq-${b.id}`}>Button {i+1} · {BUTTON_LABEL[b.id]??b.id}</Label><div className="flex items-center gap-2"><Input id={`cq-${b.id}`} value={b.title} onChange={e=>setButtons(buttons.map(x=>x.id===b.id?{...x,title:e.target.value}:x))}/><span className={`text-xs ${[...b.title].length>BUTTON_TITLE_MAX?'text-destructive':'text-muted-foreground'}`}>{[...b.title].length}/{BUTTON_TITLE_MAX}</span></div></div>)}
        <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="cq-wait">Wait for answer (seconds)</Label><Input id="cq-wait" type="number" value={wait} onChange={e=>setWait(Number(e.target.value))}/></div><div><Label htmlFor="cq-days">No answer after (days)</Label><Input id="cq-days" type="number" value={days} onChange={e=>setDays(Number(e.target.value))}/></div></div>
        {err&&<p role="alert" className="text-sm text-destructive">{err}</p>}{promiseWarnings(body).length>0&&<p role="alert" className="text-sm text-destructive">Check the wording: “{promiseWarnings(body).join('”, “')}” can read as a promise.</p>}
        <Button disabled={!!err||!body.trim()} onClick={()=>void save()}>Save Warm Flow message</Button>
      </div>
      <div className="space-y-3">
        <div className="rounded-md border p-3 text-sm"><p className="text-xs text-muted-foreground">Current saved text</p><p className="whitespace-pre-wrap">{msg.data.body}</p><p className="mt-1 text-xs text-muted-foreground">{msg.data.buttons.map(b=>b.title).join(' · ')}</p></div>
        <div aria-label="Preview" className="max-w-sm space-y-1 rounded-lg border bg-muted p-3"><p className="text-xs text-muted-foreground">Preview</p><p className="whitespace-pre-wrap rounded-md bg-card p-3 text-sm">{body}</p>{buttons.map(b=><p key={b.id} className="rounded-md bg-card p-2 text-center text-sm font-medium text-primary">{b.title}</p>)}</div>
      </div>
    </div>
  </section>;
}
