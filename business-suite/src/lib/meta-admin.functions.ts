import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { clampImportRange, importPreview, metaConnection, metaContact, suggestProcess, type MetaLeadData } from './meta-leads';
type Ctx={supabase:SupabaseClient<Database>;userId:string};
const PROCESS=z.enum(['energy','funding','account_opening','card_terminals']);
async function requireAdmin(c:Ctx){const r=await c.supabase.rpc('has_role',{_user_id:c.userId,_role:'admin'});if(r.error||!r.data)throw new Error('Admin only.');}
function token(){const t=process.env['META_PAGE_ACCESS_TOKEN'];if(!t)throw new Error('Save META_PAGE_ACCESS_TOKEN first.');return t;}
const LEAD_FIELDS='id,created_time,field_data,form_id,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,platform,is_organic,custom_disclaimer_responses';
/** Pages through a Graph edge with a hard page cap; stops cleanly on Meta rate limits. */
async function pageAll(path:string,maxPages:number){
  const {graph}=await import('./meta-leads.server');const out:Record<string,unknown>[]=[];let next:string|null=path;let pages=0;let limited:string|null=null;
  while(next&&pages<maxPages){let r;try{r=await graph(next,token());}catch(e){const m=e instanceof Error?e.message:String(e);if(/"code":\s*(4|17|32|613|80000|80001)\b/.test(m)){limited=m.slice(0,200);break;}throw e;}
    out.push(...((r['data'] as Record<string,unknown>[])??[]));pages++;
    const after=(r['paging'] as {cursors?:{after?:string};next?:string}|undefined);next=after?.next&&after.cursors?.after?`${path}${path.includes('?')?'&':'?'}after=${encodeURIComponent(after.cursors.after)}`:null;}
  return {rows:out,more:!!next,limited};
}

export const metaStatus=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  await requireAdmin(context);const conn=metaConnection(process.env as Record<string,string|undefined>);
  const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
  const [last,proc,errs]=await Promise.all([db.from('meta_lead_events').select('received_at').eq('is_test',false).order('received_at',{ascending:false}).limit(1),db.from('meta_lead_events').select('processed_at').not('processed_at','is',null).order('processed_at',{ascending:false}).limit(1),db.from('meta_lead_events').select('leadgen_id,error,received_at').not('error','is',null).is('processed_at',null).order('received_at',{ascending:false}).limit(5)]);
  let subscribed:boolean|null=null,pages:{id:string;name:string}[]=[],subError:string|null=null;
  if(conn.pageToken){try{const {graph}=await import('./meta-leads.server');const me=await graph('/me?fields=id,name',token());pages=[{id:String(me['id']),name:String(me['name']??'')}];const s=await graph(`/${pages[0]!.id}/subscribed_apps`,token());subscribed=((s['data'] as {subscribed_fields?:string[]}[])??[]).some(a=>a.subscribed_fields?.includes('leadgen'));}catch(e){subError=(e instanceof Error?e.message:String(e)).slice(0,200);}}
  return {...conn,webhookUrl:'https://servingfoxes.blankedge.co/api/public/hooks/meta-leads',pages,subscribed,subError,lastEvent:last.data?.[0]?.received_at??null,lastProcessed:proc.data?.[0]?.processed_at??null,errors:errs.data??[]};
});

export const discoverMetaForms=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  await requireAdmin(context);const {graph}=await import('./meta-leads.server');const me=await graph('/me?fields=id',token());const page=String(me['id']);
  const {rows}=await pageAll(`/${page}/leadgen_forms?fields=id,name,status,created_time,leads_count&limit=100`,10);
  const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
  for(const f of rows){const id=String(f['id']);const name=String(f['name']??id);
    const ex=await db.from('inbound_source_mappings').select('id').eq('source','meta_ads').eq('external_id',id).maybeSingle();
    const info={name,form_status:String(f['status']??'').toLowerCase()||null,form_created_time:f['created_time']?new Date(String(f['created_time'])).toISOString():null,leads_count:Number(f['leads_count']??0),page_id:page,suggested_process:suggestProcess(name),discovered_at:new Date().toISOString()};
    const r=ex.data?await db.from('inbound_source_mappings').update(info).eq('id',ex.data.id):await db.from('inbound_source_mappings').insert({source:'meta_ads',external_id:id,...info});if(r.error)throw r.error;}
  return {forms:rows.length};
});

/** Admin confirms (or clears) a form's process; suggestions never take effect on their own. */
export const confirmMetaMapping=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({formId:z.string().regex(/^\d{3,30}$/),process:PROCESS.nullable()}).parse(v)).handler(async({data,context})=>{
  await requireAdmin(context);
  const r=await context.supabase.from('inbound_source_mappings').update(data.process?{process:data.process,confirmed_at:new Date().toISOString(),confirmed_by:context.userId}:{process:null,confirmed_at:null,confirmed_by:null}).eq('source','meta_ads').eq('external_id',data.formId);if(r.error)throw r.error;return {ok:true};
});
export const saveMetaOverride=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({formId:z.string().regex(/^\d{3,30}$/),level:z.enum(['campaign','adset']),externalId:z.string().regex(/^\d{3,30}$/),name:z.string().max(200),process:PROCESS.nullable()}).parse(v)).handler(async({data,context})=>{
  await requireAdmin(context);
  const r=data.process?await context.supabase.from('meta_mapping_overrides').upsert({form_id:data.formId,level:data.level,external_id:data.externalId,name:data.name,process:data.process,confirmed_at:new Date().toISOString(),confirmed_by:context.userId},{onConflict:'form_id,level,external_id'}):await context.supabase.from('meta_mapping_overrides').delete().eq('form_id',data.formId).eq('level',data.level).eq('external_id',data.externalId);
  if(r.error)throw r.error;return {ok:true};
});

const importInput=z.object({formId:z.string().regex(/^\d{3,30}$/),from:z.string().max(40).optional(),to:z.string().max(40).optional()});
async function fetchFormLeads(formId:string,from:number,to:number){
  const filter=encodeURIComponent(JSON.stringify([{field:'time_created',operator:'GREATER_THAN',value:Math.floor(from/1000)},{field:'time_created',operator:'LESS_THAN',value:Math.ceil(to/1000)}]));
  return pageAll(`/${formId}/leads?fields=${LEAD_FIELDS}&limit=100&filtering=${filter}`,30) as Promise<{rows:MetaLeadData[];more:boolean;limited:string|null}>;
}
async function knownSets(db:SupabaseClient<Database>,leads:MetaLeadData[]){
  const ids=leads.map(l=>l.id);const cs=leads.map(metaContact);const phones=[...new Set(cs.map(c=>c.phone).filter(Boolean))];const emails=[...new Set(cs.map(c=>c.email).filter(Boolean))];
  const chunk=<T,>(a:T[])=>Array.from({length:Math.ceil(a.length/200)},(_,i)=>a.slice(i*200,i*200+200));
  const L=new Set<string>(),P=new Set<string>(),E=new Set<string>();
  for(const c of chunk(ids)){const r=await db.from('meta_leads').select('leadgen_id').in('leadgen_id',c);r.data?.forEach(x=>L.add(x.leadgen_id));}
  for(const c of chunk(phones)){const r=await db.rpc('existing_phones',{p_phones:c});(r.data as unknown[]|null)?.forEach(x=>P.add(String(x)));}
  for(const c of chunk(emails)){const r=await db.from('leads').select('email').in('email',c);r.data?.forEach(x=>x.email&&E.add(x.email.toLowerCase()));}
  return {leadgenIds:L,phones:P,emails:E};
}
/** Dry run: reads Meta and the CMS, writes only an audit row. */
export const previewMetaImport=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>importInput.parse(v)).handler(async({data,context})=>{
  await requireAdmin(context);const {from,to}=clampImportRange(data.from,data.to);
  const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
  const f=await fetchFormLeads(data.formId,from,to);const p=importPreview(f.rows,await knownSets(db,f.rows));
  await db.from('meta_import_runs').insert({form_id:data.formId,date_from:new Date(from).toISOString(),date_to:new Date(to).toISOString(),dry_run:true,total:p.total,existing:p.existing,no_contact:p.noContact,created:0,run_by:context.userId});
  return {...p,from:new Date(from).toISOString(),to:new Date(to).toISOString(),more:f.more,limited:f.limited};
});
export const runMetaImport=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>importInput.extend({confirm:z.literal(true),distribute:z.boolean(),sendWhatsApp:z.boolean()}).parse(v)).handler(async({data,context})=>{
  await requireAdmin(context);const {from,to}=clampImportRange(data.from,data.to);
  const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const {storeMetaLead}=await import('./meta-leads.server');
  const map=await db.from('inbound_source_mappings').select('process,confirmed_at,name').eq('source','meta_ads').eq('external_id',data.formId).maybeSingle();
  if(!map.data?.process||!map.data.confirmed_at)throw new Error('Confirm a process for this form first.');
  const settings=await db.from('inbound_settings').select('import_whatsapp_max_hours').eq('id',1).single();
  const f=await fetchFormLeads(data.formId,from,to);let created=0,existing=0,noContact=0,failed=0;const start=Date.now();
  for(const l of f.rows.slice(0,400)){
    if(Date.now()-start>25000)break;
    const c=metaContact(l);if(!c.email&&!c.phone){noContact++;continue;}
    const ev=await db.from('meta_lead_events').upsert({leadgen_id:l.id,raw_payload:{imported:true,lead:l} as never,processed_at:new Date().toISOString()},{onConflict:'leadgen_id',ignoreDuplicates:true});if(ev.error){failed++;continue;}
    try{const id=await storeMetaLead(db,l,{form_name:map.data.name,ad_name:l['ad_name']??null,adset_id:l['adset_id']??null,adset_name:l['adset_name']??null,campaign_id:l['campaign_id']??null,campaign_name:l['campaign_name']??null},{imported:true,distribute:data.distribute,sendWhatsApp:data.sendWhatsApp,maxHours:settings.data?.import_whatsapp_max_hours??24});if(id)created++;else existing++;}catch{failed++;}
  }
  await db.from('meta_import_runs').insert({form_id:data.formId,date_from:new Date(from).toISOString(),date_to:new Date(to).toISOString(),dry_run:false,total:f.rows.length,existing,no_contact:noContact,created,distribute:data.distribute,send_whatsapp:data.sendWhatsApp,run_by:context.userId,error:f.limited});
  return {total:f.rows.length,created,existing,noContact,failed,more:f.more||f.rows.length>400,limited:f.limited};
});

/** Admin/manager health strip for Meta inbound. */
export const metaHealth=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const [a,m]=await Promise.all([context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'}),context.supabase.rpc('is_manager',{_user_id:context.userId} as never)]);if(!a.data&&!m.data)throw new Error('Managers only.');
  const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const day=new Date();day.setUTCHours(0,0,0,0);
  const [today,waiting,called,last,alert]=await Promise.all([db.from('inbound_items').select('id',{count:'exact',head:true}).eq('source','meta_ads').gte('received_at',day.toISOString()),db.from('inbound_items').select('id',{count:'exact',head:true}).eq('source','meta_ads').eq('routing_state','waiting').is('first_call_at',null).is('dismissed_at',null),db.from('inbound_items').select('received_at,first_call_at').eq('source','meta_ads').eq('imported',false).not('first_call_at','is',null).gte('received_at',new Date(Date.now()-7*86400000).toISOString()).limit(1000),db.from('meta_lead_events').select('received_at').eq('is_test',false).order('received_at',{ascending:false}).limit(1),db.from('inbound_alerts').select('detail').is('resolved_at',null).limit(1)]);
  const mins=(called.data??[]).map(r=>(Date.parse(r.first_call_at!)-Date.parse(r.received_at))/60000);
  return {today:today.count??0,waiting:waiting.count??0,avgFirstCall:mins.length?Math.round(mins.reduce((x,y)=>x+y,0)/mins.length):null,lastEvent:last.data?.[0]?.received_at??null,alert:alert.data?.[0]?.detail??null};
});
