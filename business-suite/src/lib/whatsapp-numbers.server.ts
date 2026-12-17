import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { numberForPhoneId } from './inbound';
type Change={field?:string;value?:{event?:string;ban_info?:{waba_ban_state?:string};metadata?:{phone_number_id?:string};messages?:{id:string;from:string;text?:{body?:string};button?:{text?:string};interactive?:{button_reply?:{id?:string;title?:string}};image?:{id:string;mime_type?:string};document?:{id:string;mime_type?:string};video?:{id:string;mime_type?:string};audio?:{id:string;mime_type?:string};sticker?:{id:string;mime_type?:string}}[];statuses?:{id:string;status:string;timestamp?:string}[]}};
/** Matches each conversation to the number Meta reports (phone_number_id) and stops first-message work on replies. */
export async function tagWhatsAppNumber(db:SupabaseClient<Database>,payload:{entry?:{id?:string;changes?:Change[]}[]}){
  const numbers=await db.from('whatsapp_numbers').select('*');if(numbers.error)throw numbers.error;
  for(const entry of payload.entry??[])for(const ch of entry.changes??[]){if(ch.field==='account_update'){
    const event=ch.value?.event??'';const paused=['PARTNER_REMOVED','PARTNER_APP_UNINSTALLED','ACCOUNT_OFFBOARDED'].includes(event)||(event==='DISABLED_UPDATE'&&ch.value?.ban_info?.waba_ban_state==='DISABLE');
    if(paused||event==='ACCOUNT_RECONNECTED'){const r=await db.from('whatsapp_numbers').update({account_paused:paused,account_pause_reason:paused?event:null}).eq('waba_id',entry.id??'').eq('purpose','inbound');if(r.error)throw r.error;}
  }}
  for(const ch of payload.entry?.flatMap(e=>e.changes??[])??[]){
    const id=numberForPhoneId(numbers.data,ch.value?.metadata?.phone_number_id);
    const ids=[...(ch.value?.messages??[]).map(m=>m.id),...(ch.value?.statuses??[]).map(s=>s.id)];
    if(id&&ids.length)await db.from('whatsapp_messages').update({whatsapp_number_id:id}).in('provider_id',ids).is('whatsapp_number_id',null);
    for(const s of ch.value?.statuses??[])if(['delivered','read'].includes(s.status))await db.from('inbound_items').update({whatsapp_status:s.status}).eq('whatsapp_provider_id',s.id).in('whatsapp_status',['sent','delivered']);
    const director=await import('./director-confirm.server');
    for(const st of ch.value?.statuses??[])await director.directorStatus(db,st.id,st.status,st.timestamp?new Date(Number(st.timestamp)*1000).toISOString():new Date().toISOString());
    // Director-confirmation replies are only expected on the inbound number.
    const inboundIds=numbers.data.filter(n=>n.purpose==='inbound'&&n.active&&!n.account_paused).map(n=>n.id);
    if(id&&inboundIds.includes(id))for(const m of ch.value?.messages??[]){const media=m.image??m.document??m.video??m.audio??m.sticker;if(media){await director.handleBillMedia(db,m.from,media,m.id);continue;}const text=m.button?.text??m.interactive?.button_reply?.title??m.text?.body??'';await director.handleDirectorReply(db,m.from,text,m.interactive?.button_reply?.id??null,m.id);}
    for(const m of ch.value?.messages??[]){const leads=await db.from('whatsapp_messages').select('lead_id').eq('provider_id',m.id).not('lead_id','is',null).limit(1);const lead=leads.data?.[0]?.lead_id;if(lead)await db.from('inbound_items').update({whatsapp_status:'replied',whatsapp_replied_at:new Date().toISOString()}).eq('lead_id',lead).in('whatsapp_status',['sent','delivered','read','queued','window_queued']);}
  }
}