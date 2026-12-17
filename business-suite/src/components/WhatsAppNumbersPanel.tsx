import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Badge } from './ui/badge';
import { Switch } from './ui/switch';
import { checkWhatsAppNumber, saveInboundNumber } from '@/lib/whatsapp-numbers.functions';
import type { Database } from '@/integrations/supabase/types';
type NumberRow=Database['public']['Tables']['whatsapp_numbers']['Row'];
export function WhatsAppNumbersPanel({numbers,onChange}:{numbers:NumberRow[];onChange:()=>void}){return <section className="space-y-3"><h2 className="text-lg font-semibold">WhatsApp numbers</h2>{numbers.map(n=><NumberSettings key={n.id} number={n} onChange={onChange}/>)}</section>;}
function NumberSettings({number:n,onChange}:{number:NumberRow;onChange:()=>void}){
  const check=useServerFn(checkWhatsAppNumber);const save=useServerFn(saveInboundNumber);
  const [phone,setPhone]=useState(n.phone_number_id??'');const [waba,setWaba]=useState(n.waba_id??'');const [active,setActive]=useState(n.active);const [busy,setBusy]=useState(false);const [health,setHealth]=useState<Awaited<ReturnType<typeof check>>|null>(null);
  const inbound=n.purpose==='inbound';
  return <div className="space-y-3 border-b py-4"><div className="flex flex-wrap items-center gap-3"><strong>{n.display_number}</strong><Badge variant="outline">{inbound?'Inbound':'Outbound follow-ups'}</Badge><Badge variant={n.active?'default':'outline'}>{n.active?'Active':'Inactive'}</Badge><Button size="sm" variant="outline" disabled={busy} onClick={async()=>{setBusy(true);try{setHealth(await check({data:{id:n.id}}));}catch(e){toast.error(e instanceof Error?e.message:'Check failed');}finally{setBusy(false);}}}>Check account & sync templates</Button></div>
    {inbound&&<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><Label>Phone number ID<Input value={phone} onChange={e=>setPhone(e.target.value)}/></Label><Label>WABA ID<Input value={waba} onChange={e=>setWaba(e.target.value)}/></Label><Label>Token secret name<Input value={n.token_secret_name??'Existing connection'} readOnly/></Label><label className="flex items-center gap-2 text-sm"><Switch checked={active} onCheckedChange={setActive} aria-label="Inbound number active"/>Active</label><Button variant="outline" disabled={busy} onClick={async()=>{setBusy(true);try{await save({data:{id:n.id,phoneId:phone,wabaId:waba||null,secretName:'WHATSAPP_INBOUND_ACCESS_TOKEN',active}});toast.success('Inbound number saved');setHealth(null);onChange();}catch(e){toast.error(e instanceof Error?e.message:'Save failed');}finally{setBusy(false);}}}>Save inbound number</Button></div>}
    {health&&<><dl className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">{[['Connected',health.connected?'Yes':'No'],['Token valid',health.tokenValid===null?'Unverified':health.tokenValid?'Yes':'No'],['WABA subscribed',health.subscribed===null?'Unverified':health.subscribed?'Yes':'No'],['Quality rating',health.quality],['Approved templates',health.approvedCount??'Unverified'],['Display name',health.displayName||'Unverified']].map(([k,v])=><div key={String(k)}><dt className="text-muted-foreground">{k}</dt><dd className="font-medium break-words">{v}</dd></div>)}</dl>{health.displayName&&!health.nameMatches&&<p className="text-sm text-destructive">Display name is not Serving Foxes. Change it in Meta before messaging prospects.</p>}{health.error&&<p className="break-words text-sm text-destructive">{health.error}</p>}</>}
    {!!health?.templates.length&&<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="py-2">Template</th><th>Language</th><th>Status</th></tr></thead><tbody>{health.templates.map(t=><tr key={`${t.name}:${t.language}`} className="border-t"><td className="py-2 break-words">{t.name}</td><td>{t.language}</td><td><Badge variant="outline">{t.status}</Badge></td></tr>)}</tbody></table></div>}
  </div>;
}