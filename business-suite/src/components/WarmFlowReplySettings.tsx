import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { fillWarmFlowReply, promiseWarnings } from '@/lib/director-confirm';

const REPLIES=[['warm_flow_reply_energy','After “Energy bills”'],['warm_flow_reply_bank','After “Bank & payments”'],['warm_flow_reply_funding','After “Funding”']] as const;
const SAMPLE={first_name:'Sarah',company:'Greenfield Consulting Ltd'};

/** Editable automatic replies sent once per lead right after the concern choice is saved. */
export function WarmFlowReplySettings(){
  const q=useQuery({queryKey:['director','replies'],queryFn:async()=>{const r=await supabase.from('warm_flow_messages').select('key,body,active').in('key',REPLIES.map(([k])=>k));if(r.error)throw r.error;return r.data;}});
  if(!q.data)return null;
  return <section className="space-y-4 border-b py-4"><h2 className="text-lg font-semibold">Warm Flow messages · replies after the choice</h2><p className="text-sm text-muted-foreground">Sent automatically once per lead as soon as the choice is saved, without waiting for a caller. Placeholders: {'{first_name}'} and {'{company}'}.</p>
    {REPLIES.map(([key,label])=>{const row=q.data.find(r=>r.key===key);return row?<ReplyEditor key={key} k={key} label={label} row={row}/>:null;})}</section>;
}
function ReplyEditor({k,label,row}:{k:string;label:string;row:{body:string;active:boolean}}){
  const qc=useQueryClient();const [body,setBody]=useState(row.body);useEffect(()=>setBody(row.body),[row.body]);
  const warn=promiseWarnings(body);
  const save=async(patch:{body?:string;active?:boolean})=>{const r=await supabase.from('warm_flow_messages').update(patch).eq('key',k);if(r.error)toast.error(r.error.message);else{toast.success('Saved');void qc.invalidateQueries({queryKey:['director']});}};
  return <div className="grid gap-3 lg:grid-cols-2"><div className="space-y-2">
    <div className="flex items-center gap-2"><Label htmlFor={`wr-${k}`}>{label} · {k}</Label><Badge variant={row.active?'default':'outline'}>{row.active?'Active':'Not active'}</Badge><Switch aria-label={`${label} active`} checked={row.active} onCheckedChange={v=>void save({active:v})}/></div>
    <Textarea id={`wr-${k}`} rows={3} maxLength={1024} value={body} onChange={e=>setBody(e.target.value)}/>
    {warn.length>0&&<p role="alert" className="text-sm text-destructive">Check the wording: “{warn.join('”, “')}” can read as a promise about approval, rates, savings or timings.</p>}
    <Button size="sm" disabled={!body.trim()} onClick={()=>void save({body})}>Save</Button></div>
    <div aria-label="Preview" className="max-w-sm self-start rounded-lg border bg-muted p-3"><p className="text-xs text-muted-foreground">Preview (Sarah, Greenfield Consulting Ltd)</p><p className="whitespace-pre-wrap rounded-md bg-card p-3 text-sm">{fillWarmFlowReply(body,SAMPLE)}</p></div></div>;
}
