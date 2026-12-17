import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { metaContact, explicitMetaConsent, SAMPLE_TEST_LEAD } from './meta-leads';

/** Member or Admin, one click: sends the prepared approved first WhatsApp for an inbound item they can see. */
export const sendInboundFirstWhatsApp=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({id:z.string().uuid()}).parse(v)).handler(async({data,context})=>{
  const visible=await context.supabase.from('inbound_items').select('id').eq('id',data.id).maybeSingle();if(visible.error||!visible.data)throw new Error('Inbound prospect not available.');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {sendFirstWhatsApp}=await import('./inbound.server');
  return {sent:await sendFirstWhatsApp(supabaseAdmin,data.id,false)};
});

export const inboundConnectionStatus=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const admin=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});if(!admin.data)throw new Error('Admin only.');
  return {meta:!!(process.env['META_APP_SECRET']&&process.env['META_VERIFY_TOKEN']&&process.env['META_PAGE_ACCESS_TOKEN'])};
});

/** Admin TEST: runs parsing/consent on a sample labelled TEST. Writes nothing and never creates a lead. */
export const runMetaTestEvent=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const admin=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});if(!admin.data)throw new Error('Admin only.');
  return {label:'TEST',contact:metaContact(SAMPLE_TEST_LEAD),smsConsent:explicitMetaConsent(SAMPLE_TEST_LEAD,null,null),created:false};
});

/** Admin: lemlist campaigns for the mapping table. */
export const listLemlistCampaigns=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const admin=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});if(!admin.data)throw new Error('Admin only.');
  const {lemlistFetch}=await import('./lemlist.server');const rows=await lemlistFetch('/campaigns',{query:{version:'v2',limit:'100'}}) as {campaigns?:{_id:string;name:string}[]}|{_id:string;name:string}[];
  return (Array.isArray(rows)?rows:rows.campaigns??[]).map(c=>({id:c._id,name:c.name}));
});
async function requireAdmin(context:{supabase:import('@supabase/supabase-js').SupabaseClient<import('@/integrations/supabase/types').Database>;userId:string}){const r=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});if(r.error||!r.data)throw new Error('Admin only.');}
/** What is missing before the automatic inbound pipeline can be switched on. */
async function computeReadiness(){
  const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
  const {whatsappTemplates}=await import('./whatsapp.server');
  const {whatsappNumberHealth}=await import('./whatsapp-health.server');
  const [maps,first,pools,numbers]=await Promise.all([db.from('inbound_source_mappings').select('*'),db.from('inbound_first_messages').select('*'),db.from('member_processes').select('process,active'),db.from('whatsapp_numbers').select('*')]);
  for(const x of [maps,first,pools,numbers])if(x.error)throw x.error;
  type Item={key:string;label:string;ok:boolean;detail:string};const items:Item[]=[];
  const inbound=numbers.data!.find(n=>n.purpose==='inbound');
  let numberOk=false,numberDetail='Save the phone number ID from Meta and connect the number.';
  if(inbound?.active&&inbound.phone_number_id){try{const h=await whatsappNumberHealth(inbound);numberOk=h.connected&&h.subscribed===true&&h.nameMatches;numberDetail=h.error??(numberOk?'Connected':!h.nameMatches?'Display name is not Serving Foxes':'Check account subscription and connection');}catch(e){numberDetail=e instanceof Error?e.message:'Not connected';}}
  items.push({key:'number',label:'Inbound WhatsApp number connected',ok:numberOk,detail:numberDetail});
  const mapped=maps.data!.filter(m=>m.process);const unmapped=maps.data!.filter(m=>!m.process);
  items.push({key:'sources',label:'Sources mapped to a process',ok:mapped.length>0&&!unmapped.length,detail:!mapped.length?'Map at least one lemlist campaign or Meta form.':unmapped.length?`${unmapped.length} source(s) still need a process: ${unmapped.map(m=>m.name).join(', ')}`:`${mapped.length} mapped`});
  const noOptIn=mapped.filter(m=>m.source==='lemlist_reply'?!m.replies_allow_whatsapp:!(m.disclaimer_covers_whatsapp||m.whatsapp_consent_field));
  items.push({key:'optin',label:'WhatsApp opt-in set for every mapped source',ok:mapped.length>0&&!noOptIn.length,detail:noOptIn.length?`Missing on: ${noOptIn.map(m=>m.name).join(', ')}`:'Set'});
  let approved:{name:string;language:string;status:string}[]=[];let tplError='';try{if(!inbound)throw new Error('Inbound number missing');approved=await whatsappTemplates(inbound);}catch(e){tplError=e instanceof Error?e.message:'Template check failed';}
  const combos=[...new Set(mapped.map(m=>`${m.process}|${m.source}`))];
  const missingTpl=combos.filter(c=>{const [p,s]=c.split('|');const f=first.data!.find(x=>x.process===p&&x.source===s&&x.variant==='default'&&x.template_name.trim());return !f||!approved.some(a=>a.name===f.template_name&&a.language===f.language&&a.status==='APPROVED');});
  items.push({key:'templates',label:'Approved general WhatsApp template for each mapped process and channel',ok:!!combos.length&&!missingTpl.length&&!tplError,detail:tplError||(missingTpl.length?`Missing or not approved: ${missingTpl.map(c=>c.replace('|',' / ').replaceAll('_',' ')).join(', ')}`:combos.length?'All approved':'No mapped sources yet')});
  const procs=[...new Set(mapped.map(m=>m.process as string))];const noCallers=procs.filter(p=>!pools.data!.some(x=>x.process===p&&x.active));
  items.push({key:'callers',label:'Callers assigned to each mapped process',ok:!!procs.length&&!noCallers.length,detail:noCallers.length?`No callers for: ${noCallers.map(p=>p.replaceAll('_',' ')).join(', ')}`:procs.length?'Assigned':'No mapped processes yet'});
  return items;
}
export const inboundReadiness=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{await requireAdmin(context);return computeReadiness();});
/** Turns the automatic inbound pipeline on (only when every readiness item passes) or off. */
export const setInboundPipeline=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({on:z.boolean()}).parse(v)).handler(async({data,context})=>{
  await requireAdmin(context);
  if(data.on){const items=await computeReadiness();const missing=items.filter(i=>!i.ok);if(missing.length)throw new Error(`Not ready: ${missing.map(i=>i.label).join('; ')}`);}
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const r=await supabaseAdmin.from('inbound_settings').update({pipeline_auto:data.on}).eq('id',1);if(r.error)throw r.error;return {on:data.on};
});
/** One click (pipeline OFF): sends the lead to a live caller now. */
export const distributeInboundNow=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({id:z.string().uuid()}).parse(v)).handler(async({data,context})=>{
  const visible=await context.supabase.from('inbound_items').select('id').eq('id',data.id).maybeSingle();if(visible.error||!visible.data)throw new Error('Inbound prospect not available.');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {distributeInbound}=await import('./inbound.server');
  await distributeInbound(supabaseAdmin,data.id);return {ok:true};
});

/** Admin: readiness for the Warm Flow director-confirmation WhatsApp. */
async function directorReadiness(){
  const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const {whatsappTemplates}=await import('./whatsapp.server');const {whatsappNumberHealth}=await import('./whatsapp-health.server');
  const s=await db.from('director_confirm_settings').select('*').eq('id',1).single();if(s.error)throw s.error;
  const numbers=await db.from('whatsapp_numbers').select('*').eq('purpose','inbound');const n=numbers.data?.[0];
  let approved=false,tplDetail='';try{if(!n)throw new Error('Inbound number missing');const t=(await whatsappTemplates(n)).find(x=>x.name===s.data.template_name&&x.language===s.data.language);approved=t?.status==='APPROVED';tplDetail=approved?`${t?.name}: APPROVED`:'Template not approved on inbound account';}catch(e){tplDetail=e instanceof Error?e.message:'Template check failed';}
  const health=n?await whatsappNumberHealth(n):null;
  const pool=await db.from('member_processes').select('member_id').eq('process','account_opening').eq('active',true).limit(1);
  return [
    {key:'number',label:'Inbound WhatsApp number connected',ok:!!(n?.active&&health?.connected&&health.subscribed),detail:health?.error??n?.state??'Missing'},
    {key:'brand',label:'Serving Foxes display name',ok:!!health?.nameMatches,detail:health?.displayName||'Check display name in Meta'},
    {key:'template',label:'Approved director-confirmation template',ok:approved,detail:tplDetail},
    {key:'callers',label:'Callers in the Account opening pool',ok:!!pool.data?.length,detail:pool.data?.length?'Assigned':'Assign at least one caller'},
  ];
}
export const directorConfirmReadiness=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{await requireAdmin(context);return directorReadiness();});
export const setDirectorConfirm=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({on:z.boolean()}).parse(v)).handler(async({data,context})=>{
  await requireAdmin(context);
  if(data.on){const missing=(await directorReadiness()).filter(i=>!i.ok);if(missing.length)throw new Error(`Not ready: ${missing.map(i=>i.label).join('; ')}`);}
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const r=await supabaseAdmin.from('director_confirm_settings').update(data.on?{enabled:true,paused_reason:null,paused_at:null,error_streak:0}:{enabled:false}).eq('id',1);if(r.error)throw r.error;return {on:data.on};
});
