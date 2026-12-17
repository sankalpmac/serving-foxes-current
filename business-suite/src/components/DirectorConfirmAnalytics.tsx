import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { directorFunnel } from '@/lib/director-confirm';

/** Warm Flow director confirmation counts. Bounded read (latest 5,000 rows). */
export function DirectorConfirmAnalytics(){
  const {data}=useQuery({queryKey:['director','analytics'],queryFn:async()=>{
    const r=await supabase.from('director_confirmations').select('id,lead_id,state,sent_at,delivered_at,read_at,replied_at,converted_at').order('queued_at',{ascending:false}).limit(5000);if(r.error)throw r.error;
    const converted=r.data.filter(x=>x.converted_at).map(x=>x.lead_id);
    const items=converted.length?await supabase.from('inbound_items').select('lead_id,received_at,first_call_at').eq('source','warm_flow_whatsapp').in('lead_id',converted.slice(0,500)):{data:[],error:null};if(items.error)throw items.error;
    return directorFunnel(r.data,items.data??[]);
  }});
  if(!data)return null;
  const cells:[string,string|number][]=[['Sent',data.sent],['Delivered',data.delivered],['Read',data.read],['Confirmed',data.confirmed],['Declined',data.declined],['No reply',data.noReply],['Not on WhatsApp',data.notOnWhatsApp],['Converted to inbound',data.converted],['Confirmation → first call',data.medianMinutes==null?'—':`${data.medianMinutes} min (median)`]];
  return <section className="space-y-2"><h2 className="text-lg font-semibold">Warm Flow director confirmation</h2><div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">{cells.map(([l,v])=><div key={l} className="rounded-md border p-3"><p className="text-xs text-muted-foreground">{l}</p><p className="text-xl font-semibold">{v}</p></div>)}</div></section>;
}
