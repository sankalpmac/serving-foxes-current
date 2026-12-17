import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { PRODUCTS, PRODUCT_LABEL, type Process } from '@/lib/follow-up-engine';
import { metaStatus, discoverMetaForms, confirmMetaMapping, saveMetaOverride, previewMetaImport, runMetaImport } from '@/lib/meta-admin.functions';
import { runMetaTestEvent } from '@/lib/inbound.functions';

const fmt=(iso:string|null|undefined)=>iso?new Date(iso).toLocaleString('en-GB',{timeZone:'Europe/London'}):'—';
const err=(e:unknown)=>toast.error(e instanceof Error?e.message:'Something went wrong');
type Form={id:string;external_id:string;name:string;process:Process|null;suggested_process:Process|null;confirmed_at:string|null;form_status:string|null;form_created_time:string|null;leads_count:number|null};

/** Admin → Inbound sources → Meta: connection status, form discovery, confirmed mappings and historic import. */
export function MetaSourcesPanel(){
  const qc=useQueryClient();const status=useServerFn(metaStatus);const discover=useServerFn(discoverMetaForms);const confirm=useServerFn(confirmMetaMapping);const test=useServerFn(runMetaTestEvent);
  const st=useQuery({queryKey:['meta','status'],queryFn:()=>status(),refetchInterval:60000});
  const forms=useQuery({queryKey:['meta','forms'],queryFn:async()=>{const r=await supabase.from('inbound_source_mappings').select('id,external_id,name,process,suggested_process,confirmed_at,form_status,form_created_time,leads_count').eq('source','meta_ads').order('form_created_time',{ascending:false});if(r.error)throw r.error;return r.data as Form[];}});
  const [choice,setChoice]=useState<Record<string,Process>>({});const [importFor,setImportFor]=useState<Form|null>(null);const [busy,setBusy]=useState(false);
  const s=st.data;
  const row=(label:string,ok:boolean|null,detail?:string)=><li className="flex flex-wrap items-center gap-2"><Badge variant={ok?'default':'outline'}>{ok===null?'Unknown':ok?'OK':'Missing'}</Badge><span>{label}</span>{detail&&<span className="break-all text-xs text-muted-foreground">{detail}</span>}</li>;
  return <section className="space-y-4 border-y py-4">
   <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">Inbound sources · Meta</h2><Badge variant={s?.ready?'default':'outline'}>{s?.ready?'Connected':'Not connected'}</Badge></div>
   {st.error?<p className="text-sm text-destructive">{st.error.message}</p>:<ul className="space-y-1 text-sm">
    {row('Webhook URL',true,s?.webhookUrl)}{row('Verify token set',s?.verifyToken??false)}{row('App secret set',s?.appSecret??false)}{row('Page access token set',s?.pageToken??false)}
    {row(`Page subscribed to leadgen${s?.pages[0]?` · ${s.pages[0].name}`:''}`,s?.pageToken?s.subscribed:false,s?.subError??undefined)}
    <li>Last event received: <strong>{fmt(s?.lastEvent)}</strong> · last processed: <strong>{fmt(s?.lastProcessed)}</strong></li>
    {s?.errors.map(e=><li key={e.leadgen_id} className="text-xs text-destructive">Error on lead {e.leadgen_id}: {e.error}</li>)}
    {!!s?.missing.length&&<li className="text-xs text-muted-foreground">Add {s.missing.join(', ')} through the secure secrets form in the editor (never in chat).</li>}
   </ul>}
   <div className="flex flex-wrap gap-2"><Button size="sm" disabled={!s?.pageToken||busy} onClick={async()=>{setBusy(true);try{const r=await discover();toast.success(`${r.forms} lead forms found`);void qc.invalidateQueries({queryKey:['meta']});}catch(e){err(e);}finally{setBusy(false);}}}>Discover lead forms</Button>
    <Button size="sm" variant="outline" onClick={async()=>{try{const r=await test();toast.success(`TEST processed: ${r.contact.name} · nothing created`);}catch(e){err(e);}}}><Badge variant="secondary" className="mr-1">TEST</Badge>Send test event</Button></div>
   <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-sm"><thead><tr className="border-b text-left">{['Form','Status','Created','Leads','Process',''].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>
    {(forms.data??[]).map(f=>{const confirmed=!!(f.process&&f.confirmed_at);const pick=choice[f.external_id]??f.process??f.suggested_process??undefined;return <tr key={f.id} className="border-b align-top">
     <td className="p-2"><div className="font-medium">{f.name}</div><div className="text-xs text-muted-foreground">{f.external_id}</div><Overrides formId={f.external_id}/></td>
     <td className="p-2"><Badge variant={f.form_status==='active'?'default':'outline'}>{f.form_status??'—'}</Badge></td><td className="p-2">{fmt(f.form_created_time)}</td><td className="p-2">{f.leads_count??'—'}</td>
     <td className="p-2">{confirmed?<Badge>{PRODUCT_LABEL[f.process!]}</Badge>:<Badge variant="destructive">Process needed</Badge>}{!confirmed&&f.suggested_process&&<p className="text-xs text-muted-foreground">Suggested: {PRODUCT_LABEL[f.suggested_process]}</p>}
      <div className="mt-1 flex gap-1"><Select value={pick??""} onValueChange={v=>setChoice({...choice,[f.external_id]:v as Process})}><SelectTrigger className="h-8 w-44" aria-label="Process for form"><SelectValue placeholder="Choose process"/></SelectTrigger><SelectContent>{PRODUCTS.map(p=><SelectItem key={p} value={p}>{PRODUCT_LABEL[p]}</SelectItem>)}</SelectContent></Select>
       <Button size="sm" variant="outline" disabled={!pick||(confirmed&&pick===f.process)} onClick={async()=>{try{await confirm({data:{formId:f.external_id,process:pick as Process}});toast.success('Mapping confirmed');void qc.invalidateQueries({queryKey:['meta']});}catch(e){err(e);}}}>Confirm</Button>
       {confirmed&&<Button size="sm" variant="ghost" onClick={async()=>{try{await confirm({data:{formId:f.external_id,process:null}});void qc.invalidateQueries({queryKey:['meta']});}catch(e){err(e);}}}>Clear</Button>}</div></td>
     <td className="p-2"><Button size="sm" variant="outline" disabled={!confirmed||!s?.pageToken} onClick={()=>setImportFor(f)}>Import existing Meta leads</Button></td></tr>;})}
   </tbody></table>{!forms.data?.length&&<p className="py-4 text-sm text-muted-foreground">No forms yet. Use Discover lead forms once the page token is saved.</p>}</div>
   <ImportDialog form={importFor} onClose={()=>setImportFor(null)}/>
  </section>;
}

function Overrides({formId}:{formId:string}){
  const qc=useQueryClient();const save=useServerFn(saveMetaOverride);const [open,setOpen]=useState(false);const [level,setLevel]=useState<'campaign'|'adset'>('campaign');const [id,setId]=useState('');const [name,setName]=useState('');const [proc,setProc]=useState<Process>();
  const {data=[]}=useQuery({queryKey:['meta','overrides',formId],queryFn:async()=>{const r=await supabase.from('meta_mapping_overrides').select('*').eq('form_id',formId);if(r.error)throw r.error;return r.data;}});
  return <div className="mt-1 text-xs">{data.map(o=><div key={o.id} className="flex items-center gap-1">{o.level==='adset'?'Ad set':'Campaign'} {o.name||o.external_id} → {PRODUCT_LABEL[o.process as Process]}<Button size="sm" variant="ghost" className="h-6 px-1" onClick={async()=>{try{await save({data:{formId,level:o.level as 'campaign',externalId:o.external_id,name:o.name,process:null}});void qc.invalidateQueries({queryKey:['meta','overrides',formId]});}catch(e){err(e);}}}>Remove</Button></div>)}
   {open?<div className="mt-1 flex flex-wrap gap-1"><Select value={level} onValueChange={v=>setLevel(v as 'campaign')}><SelectTrigger className="h-7 w-28" aria-label="Override level"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="campaign">Campaign</SelectItem><SelectItem value="adset">Ad set</SelectItem></SelectContent></Select><Input className="h-7 w-32" placeholder="ID" value={id} onChange={e=>setId(e.target.value)}/><Input className="h-7 w-32" placeholder="Name" value={name} onChange={e=>setName(e.target.value)}/><Select value={proc??""} onValueChange={v=>setProc(v as Process)}><SelectTrigger className="h-7 w-36" aria-label="Override process"><SelectValue placeholder="Process"/></SelectTrigger><SelectContent>{PRODUCTS.map(p=><SelectItem key={p} value={p}>{PRODUCT_LABEL[p]}</SelectItem>)}</SelectContent></Select><Button size="sm" className="h-7" disabled={!proc||!/^\d{3,30}$/.test(id)} onClick={async()=>{try{await save({data:{formId,level,externalId:id,name,process:proc!}});setOpen(false);setId('');setName('');void qc.invalidateQueries({queryKey:['meta','overrides',formId]});}catch(e){err(e);}}}>Confirm override</Button></div>
   :<button className="text-primary underline-offset-2 hover:underline" onClick={()=>setOpen(true)}>Override by campaign or ad set</button>}</div>;
}

function ImportDialog({form,onClose}:{form:Form|null;onClose:()=>void}){
  const preview=useServerFn(previewMetaImport);const run=useServerFn(runMetaImport);const qc=useQueryClient();
  const today=new Date().toISOString().slice(0,10);const [from,setFrom]=useState(new Date(Date.now()-14*86400000).toISOString().slice(0,10));const [to,setTo]=useState(today);
  const [p,setP]=useState<Awaited<ReturnType<typeof preview>>|null>(null);const [distribute,setDistribute]=useState(true);const [wa,setWa]=useState(false);const [busy,setBusy]=useState(false);
  const min=new Date(Date.now()-90*86400000).toISOString().slice(0,10);
  const close=()=>{setP(null);onClose();};
  return <Dialog open={!!form} onOpenChange={o=>!o&&close()}><DialogContent><DialogHeader><DialogTitle>Import existing Meta leads</DialogTitle><DialogDescription>{form?.name} · up to 90 days. A preview runs first and changes nothing.</DialogDescription></DialogHeader>
   <div className="flex flex-wrap gap-2 text-sm"><label>From<Input type="date" min={min} max={to} value={from} onChange={e=>{setFrom(e.target.value);setP(null);}}/></label><label>To<Input type="date" min={from} max={today} value={to} onChange={e=>{setTo(e.target.value);setP(null);}}/></label></div>
   {p&&<div className="space-y-2 text-sm"><ul className="grid grid-cols-2 gap-1"><li>Leads found: <strong>{p.total}</strong></li><li>Already in the CMS: <strong>{p.existing}</strong></li><li>No phone or email: <strong>{p.noContact}</strong></li><li>Would be created: <strong>{p.create}</strong></li></ul>{p.limited&&<p className="text-xs text-destructive">Meta rate limit reached; the preview covers part of the range.</p>}
    <label className="flex items-center gap-2"><Switch checked={distribute} onCheckedChange={setDistribute}/>Distribute to callers</label><label className="flex items-center gap-2"><Switch checked={wa} onCheckedChange={setWa}/>Send first WhatsApp (only leads under the age limit, with opt-in)</label></div>}
   <DialogFooter>{!p?<Button disabled={busy||!form} onClick={async()=>{setBusy(true);try{setP(await preview({data:{formId:form!.external_id,from:new Date(from).toISOString(),to:new Date(`${to}T23:59:59Z`).toISOString()}}));}catch(e){err(e);}finally{setBusy(false);}}}>Preview (dry run)</Button>
    :<Button disabled={busy||!p.create} onClick={async()=>{setBusy(true);try{const r=await run({data:{formId:form!.external_id,from:p.from,to:p.to,confirm:true,distribute,sendWhatsApp:wa}});toast.success(`${r.created} imported · ${r.existing} already present${r.more?' · run again to continue':''}`);void qc.invalidateQueries({queryKey:['inbound']});close();}catch(e){err(e);}finally{setBusy(false);}}}>Confirm import of {p.create}</Button>}</DialogFooter>
  </DialogContent></Dialog>;
}
