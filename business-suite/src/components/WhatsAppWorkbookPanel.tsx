import {useQuery} from '@tanstack/react-query';
import {useServerFn} from '@tanstack/react-start';
import {RefreshCw} from 'lucide-react';
import {getWhatsAppTemplates} from '@/lib/whatsapp.functions';
import {whatsappSequence} from '@/lib/whatsapp-sequence';
import {Button} from '@/components/ui/button';
import {Badge} from '@/components/ui/badge';
import {supabase} from '@/integrations/supabase/client';
export function WhatsAppWorkbookPanel(){
 const fetchTemplates=useServerFn(getWhatsAppTemplates);
 const query=useQuery({queryKey:['whatsapp-provider-templates'],queryFn:()=>fetchTemplates(),retry:false});
 const runs=useQuery({queryKey:['whatsapp-workbook-runs'],refetchInterval:30000,queryFn:async()=>{const r=await supabase.from('whatsapp_sequence_runs').select('id,client_name,next_step,state,last_error').order('updated_at',{ascending:false}).limit(20);if(r.error)throw r.error;return r.data;}});
 return <section className="space-y-3 border-b border-border pb-4"><div className="flex items-center justify-between"><h3 className="font-semibold">Workbook WhatsApp sequence</h3><Button variant="ghost" size="icon" title="Check Meta approval" aria-label="Check Meta approval" onClick={()=>void query.refetch()}><RefreshCw className="size-4"/></Button></div>{query.error?<p role="alert" className="text-destructive">{query.error.message}</p>:null}{whatsappSequence.map(item=><details key={item.name} className="rounded-md border border-border p-3"><summary className="cursor-pointer text-sm font-medium">{item.step===0?'First message':`Follow-up ${item.step}`} · Day {item.day} <Badge variant="outline">{query.data?.find(t=>t.name===item.name&&t.language==='en_GB')?.status??'Checking'}</Badge></summary><div className="mt-3 space-y-2"><p className="whitespace-pre-wrap text-sm">{item.body}</p><p className="text-xs text-muted-foreground">{item.footer}</p><div className="flex flex-wrap gap-2">{item.buttons.map(b=><Badge key={b.text} variant="secondary">{b.text}</Badge>)}</div></div></details>)}{runs.error?<p role="alert" className="text-destructive">{runs.error.message}</p>:null}{runs.data?.map(run=><p key={run.id} className="break-words text-sm">{run.client_name} · {run.state} · Step {run.next_step}{run.last_error?` · ${run.last_error}`:''}</p>)}</section>;
}