import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { answersOf, effectiveProcess, explicitMetaConsent, fillMissing, importAllowsWhatsApp, metaContact, type MetaLeadData } from './meta-leads';
import { whatsappOptIn } from './inbound';
import { createInboundItem, mappingFor } from './inbound.server';
type DB=SupabaseClient<Database>;
export const GRAPH='https://graph.facebook.com/v25.0';
export async function graph(path:string,token:string){const r=await fetch(`${GRAPH}${path}${path.includes('?')?'&':'?'}access_token=${encodeURIComponent(token)}`);const t=await r.text();if(!r.ok)throw new Error(`Meta [${r.status}]: ${t.slice(0,300)}`);return JSON.parse(t) as Record<string,unknown>;}

/** Merges one fetched Meta lead into the CMS: one lead per person, never blank-overwrites, consent only from an explicit field. */
export type StoreOpts={imported?:boolean;distribute?:boolean;sendWhatsApp?:boolean;maxHours?:number};
export async function storeMetaLead(db:DB,data:MetaLeadData,extra:Record<string,unknown>,opts:StoreOpts={}){
  const c=metaContact(data);if(!c.email&&!c.phone)throw new Error('Meta lead has no email or phone');
  const mapping=await mappingFor(db,'meta_ads',data.form_id??null);
  const ov=data.form_id?await db.from('meta_mapping_overrides').select('level,external_id,process,confirmed_at').eq('form_id',data.form_id):{data:[]};
  const process=effectiveProcess(mapping,(ov.data??[]) as never,{campaign_id:String(data['campaign_id']??extra['campaign_id']??'')||null,adset_id:String(data['adset_id']??extra['adset_id']??'')||null}) as Database['public']['Enums']['follow_up_process']|null;
  if(opts.imported){const dup=await db.from('meta_leads').select('lead_id').eq('leadgen_id',data.id).maybeSingle();if(dup.data)return null;}
  let lead=null as null|Record<string,unknown>;
  if(c.email){const r=await db.from('leads').select('*').ilike('email',c.email).limit(1);if(r.error)throw r.error;lead=r.data[0]??null;}
  if(!lead&&c.phone){const r=await db.rpc('existing_phones',{p_phones:[c.phone]});if(!r.error&&r.data?.length){const m=await db.from('leads').select('*').eq('phone',String(r.data[0])).limit(1);lead=m.data?.[0]??null;}}
  const incoming={full_name:c.name,email:c.email,phone:c.phone,company:c.company,job_title:c.job_title};
  let leadId:string;
  if(lead){leadId=String(lead['id']);const u=await db.from('leads').update({...fillMissing(lead,incoming),follow_up_direction:'inbound',lead_source:'meta_ads'}).eq('id',leadId);if(u.error)throw u.error;}
  else{const r=await db.from('leads').insert({full_name:c.name||c.email||c.phone,email:c.email||null,phone:c.phone||null,company:c.company||null,job_title:c.job_title||null,source:'meta_ads',lead_source:'meta_ads',follow_up_direction:'inbound',process:process??null}).select('id').single();if(r.error)throw r.error;leadId=r.data.id;}
  const consent=explicitMetaConsent(data,mapping?.sms_consent_field??null,mapping?.sms_consent_wording??null);
  const m=await db.from('meta_leads').upsert({leadgen_id:data.id,lead_id:leadId,full_name:c.name,phone:c.phone,email:c.email,company:c.company,job_title:c.job_title,created_time:data.created_time??null,form_id:data.form_id??null,ad_id:data.ad_id??null,platform:data.platform??null,answers:data.field_data??[],consent,raw_json:data as never,...extra},{onConflict:'leadgen_id'});if(m.error)throw m.error;
  await db.from('inbound_lead_events').upsert({lead_id:leadId,source:'meta_ads',external_id:data.id,process:process??null},{onConflict:'source,external_id',ignoreDuplicates:true});
  if(consent)await db.rpc('follow_up_lead_sms_consent',{p_lead:leadId,p_note:consent.note}).then(r=>r.error&&console.error('Meta SMS consent',r.error.message));
  await db.from('lead_events').insert({lead_id:leadId,type:'meta_lead',detail:`${opts.imported?'Meta lead imported':'Meta lead received'} · ${[extra['campaign_name'],extra['adset_name'],extra['ad_name'],extra['form_name']].filter(Boolean).join(' · ')}`,actor_name:'Meta ads'});
  await createInboundItem(db,{leadId,source:'meta_ads',externalId:data.id,label:'New',process:process??null,receivedAt:data.created_time?new Date(data.created_time).toISOString():new Date().toISOString(),answers:{...answersOf(data),__form_id:data.form_id??''},mappingId:mapping?.id??null,...(opts.imported?{imported:true,suppressWhatsApp:!importAllowsWhatsApp({sendWhatsApp:!!opts.sendWhatsApp,maxHours:opts.maxHours??24},data.created_time,whatsappOptIn('meta_ads',mapping,answersOf(data))),distributeNow:opts.distribute!==false}:{})});
  return leadId;
}

export async function processMetaEvents(db:DB){
  const token=process.env['META_PAGE_ACCESS_TOKEN'];if(!token)return {processed:0,connected:false};
  const rows=await db.from('meta_lead_events').select('*').is('processed_at',null).eq('is_test',false).lte('retry_at',new Date().toISOString()).order('received_at').limit(20);if(rows.error)throw rows.error;
  let processed=0;
  for(const e of rows.data){
    try{
      const data=await graph(`/${encodeURIComponent(e.leadgen_id)}?fields=id,created_time,field_data,form_id,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,platform,is_organic,custom_disclaimer_responses`,token) as MetaLeadData;
      let form_name:string|null=null,page_id:string|null=null;
      if(data.form_id){try{const f=await graph(`/${encodeURIComponent(data.form_id)}?fields=name,page`,token);form_name=String(f['name']??'')||null;page_id=String((f['page'] as {id?:string}|undefined)?.id??'')||null;}catch{/* optional */}}
      await storeMetaLead(db,data,{form_name,page_id,ad_name:data['ad_name']??null,adset_id:data['adset_id']??null,adset_name:data['adset_name']??null,campaign_id:data['campaign_id']??null,campaign_name:data['campaign_name']??null});
      await db.from('meta_lead_events').update({processed_at:new Date().toISOString(),error:null}).eq('id',e.id);processed++;
    }catch(err){await db.from('meta_lead_events').update({error:(err instanceof Error?err.message:String(err)).slice(0,500),attempts:e.attempts+1,retry_at:new Date(Date.now()+Math.min(3600000,300000*(e.attempts+1))).toISOString()}).eq('id',e.id);}
  }
  return {processed,connected:true};
}