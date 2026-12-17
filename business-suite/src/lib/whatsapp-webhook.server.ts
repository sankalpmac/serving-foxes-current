import { z } from 'zod';
import { validMetaSignature } from './meta-signature.server';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
const rawSchema=z.object({object:z.literal('whatsapp_business_account'),entry:z.array(z.object({id:z.string().regex(/^\d{5,30}$/),changes:z.array(z.object({field:z.string().max(100),value:z.record(z.string(),z.unknown())})).max(50)})).min(1).max(50)});
/** Direct Meta callback verification uses the existing Meta app secret, never a number token. */
export async function verifyDirectWhatsApp(request:Request){
  const secret=process.env['META_APP_SECRET'];if(!secret)throw new Error('Meta app secret not configured');
  const reader=request.body?.getReader();if(!reader)throw new Error('Missing body');const chunks:Uint8Array[]=[];let bytes=0;
  for(;;){const r=await reader.read();if(r.done)break;bytes+=r.value.length;if(bytes>4*1024*1024){await reader.cancel();throw new Error('Body too large');}chunks.push(r.value);}
  const all=new Uint8Array(bytes);let offset=0;for(const c of chunks){all.set(c,offset);offset+=c.length;}const raw=new TextDecoder().decode(all);
  if(!validMetaSignature(raw,request.headers.get('x-hub-signature-256'),secret))throw new Error('Invalid signature');
  const payload=rawSchema.parse(JSON.parse(raw));
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',all)),b=>b.toString(16).padStart(2,'0')).join('');
  return payload.entry.flatMap((e,ei)=>e.changes.map((c,ci)=>({delivery:`meta-wa:${hash}:${ei}:${ci}`,event:c.field==='messages'?(Array.isArray(c.value['messages'])?'whatsapp.message':'whatsapp.status'):c.field==='account_update'?'whatsapp.direct_account_update':`whatsapp.${c.field}`,payload:{object:payload.object,entry:[{id:e.id,changes:[c]}]}})));
}
export async function storeWhatsAppDelivery(db:SupabaseClient<Database>,delivery:string,event:string,payload:unknown){
  const r=await db.from('whatsapp_webhook_events').upsert({delivery_id:delivery,event,payload:payload as never},{onConflict:'delivery_id',ignoreDuplicates:true});if(r.error)throw r.error;
  const p=await db.rpc('whatsapp_process_delivery',{_delivery_id:delivery});if(p.error)throw p.error;
  const {tagWhatsAppNumber}=await import('./whatsapp-numbers.server');await tagWhatsAppNumber(db,payload as Parameters<typeof tagWhatsAppNumber>[1]);
  const done=await db.from('whatsapp_webhook_events').update({tagged_at:new Date().toISOString(),processing_error:null}).eq('delivery_id',delivery);if(done.error)throw done.error;
}