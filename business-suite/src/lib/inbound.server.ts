import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { fillParameters, insideInboundWindow, notOnWhatsApp, slaExpired, whatsappOptIn, type InboundSource } from './inbound';
import { nextAutomaticStage, templateForIntent } from './inbound-pipeline';
import { whatsappSender, whatsappRequest, whatsappTemplates } from './whatsapp.server';
import { whatsappPhone } from './whatsapp';
type DB=SupabaseClient<Database>;type Process=Database['public']['Enums']['follow_up_process'];

export async function mappingFor(db:DB,source:InboundSource,externalId:string|null){if(!externalId)return null;const r=await db.from('inbound_source_mappings').select('*').eq('source',source).eq('external_id',externalId).maybeSingle();if(r.error)throw r.error;return r.data;}

const timeline=(db:DB,lead:string,detail:string)=>db.from('lead_events').insert({lead_id:lead,type:'inbound_pipeline',detail,actor_name:'Inbound'});
const CHANNEL:Record<InboundSource,string>={meta_ads:'Meta',lemlist_reply:'Lemlist',warm_flow_whatsapp:'Warm Flow WhatsApp'};
function customerText(answers:Record<string,string>){return Object.entries(answers).filter(([k])=>!k.startsWith('__')).map(([k,v])=>k==='reply'?v:`${k}: ${v}`).join('\n').slice(0,8000);}

/** Stage 1 (ingest & segregate). Creates the item once, records process/channel, classifies intent, then hands to the pipeline. */
export async function createInboundItem(db:DB,input:{leadId:string;source:InboundSource;externalId:string;label:'Positive'|'Amber'|'New';process:Process|null;replyId?:string|null;receivedAt:string;answers:Record<string,string>;mappingId:string|null;imported?:boolean;suppressWhatsApp?:boolean;distributeNow?:boolean}){
  const exists=await db.from('inbound_items').select('id').eq('source',input.source).eq('external_id',input.externalId).maybeSingle();if(exists.error)throw exists.error;if(exists.data)return exists.data.id;
  const message=customerText(input.answers);
  const ins=await db.from('inbound_items').insert({lead_id:input.leadId,source:input.source,external_id:input.externalId,label:input.label,process:input.process,reply_id:input.replyId??null,received_at:input.receivedAt,customer_message:message,routing_state:input.process?'pending':'process_needed',imported:!!input.imported,suppress_auto_whatsapp:!!input.suppressWhatsApp,...(input.suppressWhatsApp?{whatsapp_status:'blocked',whatsapp_note:input.imported?'Imported lead · no automatic WhatsApp':'Automatic WhatsApp off'}:{})}).select('id').single();
  if(ins.error){if(ins.error.code==='23505')return null;throw ins.error;}
  if(!input.process){await timeline(db,input.leadId,`1 · Received via ${CHANNEL[input.source]} · Process needed (pipeline waits for a person to choose)`);return ins.data.id;}
  const p=await db.rpc('follow_up_set_process',{p_lead:input.leadId,p_process:input.process});if(p.error)console.error('Inbound process',p.error.message);
  await timeline(db,input.leadId,`1 · Received via ${CHANNEL[input.source]} · ${input.process.replaceAll('_',' ')} process`);
  await advanceInbound(db,ins.data.id,input.answers);
  if(input.distributeNow){try{await distributeInbound(db,ins.data.id);}catch(e){console.error('Inbound distribute',e instanceof Error?e.message:e);}}
  return ins.data.id;
}

async function classifyItemIntent(db:DB,itemId:string){
  const item=await db.from('inbound_items').select('lead_id,process,intent,customer_message').eq('id',itemId).single();if(item.error)throw item.error;
  if(item.data.intent||!item.data.process)return item.data.intent;
  const intents=await db.from('inbound_intents').select('key,label,keywords').eq('process',item.data.process);if(intents.error)throw intents.error;
  const {classifyIntent}=await import('./inbound-classification.server');
  const intent=await classifyIntent(item.data.customer_message??'',intents.data);
  await db.from('inbound_items').update({intent}).eq('id',itemId);
  await timeline(db,item.data.lead_id,`Intent: ${intents.data.find(i=>i.key===intent)?.label??'General'}`);
  return intent;
}

/** Runs the automatic stages in order (WhatsApp, then distribution). With the master switch OFF it only prepares one-click tasks. */
export async function advanceInbound(db:DB,itemId:string,answers?:Record<string,string>){
  const [item,settings]=await Promise.all([db.from('inbound_items').select('*').eq('id',itemId).single(),db.from('inbound_settings').select('*').eq('id',1).single()]);
  if(item.error)throw item.error;if(settings.error)throw settings.error;
  if(!item.data.process||item.data.dismissed_at)return;
  const intent=await classifyItemIntent(db,itemId);
  if(!item.data.suppress_auto_whatsapp&&!item.data.whatsapp_template&&item.data.whatsapp_status==='queued')await prepareFirstWhatsApp(db,itemId,answers??{},intent);
  if(!settings.data.pipeline_auto)return;
  let cur=(await db.from('inbound_items').select('*').eq('id',itemId).single()).data;if(!cur)return;
  if(nextAutomaticStage(cur,settings.data)==='whatsapp'){
    await db.from('inbound_items').update({whatsapp_started_at:new Date().toISOString()}).eq('id',itemId).is('whatsapp_started_at',null);
    if(!insideInboundWindow(new Date(),settings.data.window_start,settings.data.window_end)){
      await db.from('inbound_items').update({whatsapp_status:'window_queued',whatsapp_note:'Queued until the send window opens'}).eq('id',itemId).eq('whatsapp_status','queued');
      await timeline(db,cur.lead_id,'2 · WhatsApp queued for the send window');
    }else{try{await sendFirstWhatsApp(db,itemId,true);}catch(e){console.error('Inbound first WhatsApp',e instanceof Error?e.message:e);}}
    cur=(await db.from('inbound_items').select('*').eq('id',itemId).single()).data;if(!cur)return;
  }
  if(nextAutomaticStage(cur,settings.data)==='distribute')await distributeInbound(db,itemId);
}

/** Stage 3: puts the lead in "Inbound: call now" and assigns a live caller. */
export async function distributeInbound(db:DB,itemId:string){
  const item=await db.from('inbound_items').select('lead_id,whatsapp_status,whatsapp_note,routing_state').eq('id',itemId).single();if(item.error)throw item.error;
  if(!['pending','process_needed'].includes(item.data.routing_state))return;
  const r=await db.rpc('inbound_route',{p_item:itemId,p_reason:'new'});if(r.error)throw r.error;
  const after=await db.from('inbound_items').select('routing_state').eq('id',itemId).single();
  await timeline(db,item.data.lead_id,`3 · ${after.data?.routing_state==='assigned'?'Sent to a live caller':'Waiting for a caller'} · WhatsApp ${(item.data.whatsapp_status??'').replaceAll('_',' ')}${item.data.whatsapp_note?` (${item.data.whatsapp_note})`:''}`);
}

export async function prepareFirstWhatsApp(db:DB,itemId:string,answers:Record<string,string>,intent:string|null=null){
  const item=await db.from('inbound_items').select('*,leads(full_name,company,phone,contact_stopped_at,assigned_to)').eq('id',itemId).single();if(item.error)throw item.error;
  const lead=item.data.leads as unknown as {full_name:string;company:string|null;phone:string|null;contact_stopped_at:string|null};
  const set=async(status:string,note:string|null,extra:Record<string,unknown>={})=>{await db.from('inbound_items').update({whatsapp_status:status,whatsapp_note:note,...extra}).eq('id',itemId);await timeline(db,item.data.lead_id,status==='queued'?`2 · WhatsApp ready · ${String(extra['whatsapp_template']??'').split('|')[0]}`:`2 · WhatsApp ${status} · ${note}`);};
  if(lead.contact_stopped_at)return set('blocked','Contact stopped');
  if(!item.data.process)return set('blocked','Process needed');
  const source=item.data.source as InboundSource;
  const mappingExternal=source==='meta_ads'?answers['__form_id']??null:answers['__campaign_id']??null;
  const mapping=await mappingFor(db,source,mappingExternal);
  if(!whatsappOptIn(source,mapping,answers))return set('blocked','No WhatsApp opt-in');
  if(!lead.phone)return set('blocked','No phone number');
  const templates=await db.from('inbound_first_messages').select('*').eq('process',item.data.process).eq('source',source);if(templates.error)throw templates.error;
  const t=templateForIntent(templates.data,intent);if(!t)return set('blocked','No approved WhatsApp template');
  const values={name:lead.full_name,first_name:lead.full_name.split(' ')[0]??lead.full_name,company:lead.company??'',product:item.data.process.replaceAll('_',' '),amount:Object.entries(answers).find(([k])=>k.includes('amount'))?.[1]??'',contract_end:Object.entries(answers).find(([k])=>k.includes('contract')||k.includes('renewal'))?.[1]??''};
  const params=fillParameters(t.parameters,values);if(!params)return set('blocked','Template details missing for this lead');
  return set('queued',null,{whatsapp_template:`${t.template_name}|${t.language}`,whatsapp_parameters:params});
}

/** Sends the single approved first template. Reserved once; ambiguous outcomes are never retried. */
export async function sendFirstWhatsApp(db:DB,itemId:string,automatic:boolean){
  const [item,settings,numbers]=await Promise.all([db.from('inbound_items').select('*').eq('id',itemId).single(),db.from('inbound_settings').select('*').eq('id',1).single(),db.from('whatsapp_numbers').select('*')]);
  if(item.error)throw item.error;if(settings.error)throw settings.error;if(numbers.error)throw numbers.error;
  if(!['queued','window_queued'].includes(item.data.whatsapp_status)||!item.data.whatsapp_template)throw new Error(item.data.whatsapp_note??'Nothing to send');
  if(automatic&&!settings.data.pipeline_auto)return false;
  if(!insideInboundWindow(new Date(),settings.data.window_start,settings.data.window_end))throw new Error('Outside the inbound send window; queued.');
  // Inbound-only number; never falls back to the outbound number for the first message.
  let sender;try{sender=await whatsappSender(db,{use:'inbound_first',leadId:item.data.lead_id});}catch(e){const reason=e instanceof Error?e.message:'Inbound WhatsApp number not connected';await db.from('inbound_items').update({whatsapp_status:'blocked',whatsapp_note:reason}).eq('id',itemId);throw e;}
  const open=await db.rpc('lead_contact_open',{p_lead:item.data.lead_id});if(open.error||!open.data)throw new Error('Contact stopped');
  const lead=await db.from('leads').select('phone').eq('id',item.data.lead_id).single();if(lead.error||!lead.data.phone)throw new Error('No phone number');
  const [name,language]=item.data.whatsapp_template.split('|') as [string,string];
  const number=numbers.data.find(n=>n.id===sender.numberId);
  if(!number)throw new Error('Inbound number missing');
  const approved=(await whatsappTemplates(number)).find(t=>t.name===name&&t.language===language);
  if(!approved||approved.status!=='APPROVED'){await db.from('inbound_items').update({whatsapp_status:'blocked',whatsapp_note:'Template not approved on inbound account'}).eq('id',itemId);return false;}
  const reserve=await db.from('inbound_items').update({whatsapp_reserved_at:new Date().toISOString(),whatsapp_status:'sending'}).eq('id',itemId).in('whatsapp_status',['queued','window_queued']).is('whatsapp_reserved_at',null).select('id');
  if(reserve.error||!reserve.data.length)throw new Error('Already in progress');
  const params=Array.isArray(item.data.whatsapp_parameters)?item.data.whatsapp_parameters.map(String):[];
  try{
    const r=await whatsappRequest('/messages',{messaging_product:'whatsapp',to:whatsappPhone(lead.data.phone),type:'template',template:{name,language:{code:language},components:params.length?[{type:'body',parameters:params.map(text=>({type:'text',text}))}]:[]}},sender);
    const id=r.messages?.[0]?.id??null;
    await db.from('whatsapp_messages').insert({lead_id:item.data.lead_id,phone:whatsappPhone(lead.data.phone),direction:'outbound',provider_id:id,body:`Template ${name}`,template_name:name,state:'accepted',whatsapp_number_id:sender.numberId});
    await db.from('inbound_items').update({whatsapp_status:'sent',whatsapp_provider_id:id}).eq('id',itemId);
    await db.from('lead_events').insert({lead_id:item.data.lead_id,type:'inbound_whatsapp',detail:`2 · First WhatsApp sent · ${name}`,actor_name:automatic?'Inbound':'Member'});
    return true;
  }catch(e){
    const msg=e instanceof Error?e.message:String(e);
    if(notOnWhatsApp(msg)){await db.from('inbound_items').update({whatsapp_status:'not_on_whatsapp',whatsapp_note:'Not on WhatsApp'}).eq('id',itemId);await db.from('lead_events').insert({lead_id:item.data.lead_id,type:'inbound_whatsapp',detail:'2 · Not on WhatsApp · skipped, calls continue',actor_name:'Inbound'});return false;}
    await db.from('inbound_items').update({whatsapp_status:'failed',whatsapp_note:msg.slice(0,300)}).eq('id',itemId);throw e;
  }
}

/** Cron pass: continues pending pipelines (only with the master switch ON), retries waiting items, reassigns after the response time, and sends window-queued messages once the window opens. */
export async function processInbound(db:DB){
  const settings=await db.from('inbound_settings').select('*').eq('id',1).single();if(settings.error)throw settings.error;
  const open=await db.from('inbound_items').select('id,assigned_at,first_call_at,routing_state,whatsapp_status').is('dismissed_at',null).is('first_call_at',null).order('received_at').limit(200);if(open.error)throw open.error;
  let routed=0,sent=0;
  for(const i of open.data){
    try{
      if(i.routing_state==='pending'){await advanceInbound(db,i.id);routed++;continue;}
      if(!settings.data.pipeline_auto)continue;
      if(i.routing_state==='waiting'){const r=await db.rpc('inbound_route',{p_item:i.id,p_reason:'new'});if(!r.error&&r.data)routed++;}
      else if(slaExpired(i.assigned_at,i.first_call_at,settings.data.sla_minutes)){const r=await db.rpc('inbound_route',{p_item:i.id,p_reason:'sla'});if(!r.error)routed++;}
      if(i.whatsapp_status==='window_queued'&&insideInboundWindow(new Date(),settings.data.window_start,settings.data.window_end)){if(await sendFirstWhatsApp(db,i.id,true))sent++;}
    }catch(e){console.error('Inbound pipeline',e instanceof Error?e.message:e);}
  }
  if(settings.data.auto_start){const ready=await db.from('inbound_items').select('lead_id,process').is('dismissed_at',null).not('process','is',null).limit(50);for(const r of ready.data??[]){const has=await db.from('follow_up_enrolments').select('id').eq('lead_id',r.lead_id).in('state',['active','paused','pending','blocked']).limit(1);if(!has.data?.length){const e=await db.rpc('enroll_leads',{lead_ids:[r.lead_id],product:r.process as never});if(e.error)console.error('Inbound auto-start',e.error.message);}}}
  await waitingAlert(db,settings.data.waiting_alert_threshold);
  return {routed,sent};
}
/** Raises one open alert for Admins/managers when too many prospects wait for a caller; resolves it when the queue drains. */
export async function waitingAlert(db:DB,threshold:number){
  const w=await db.from('inbound_items').select('id',{count:'exact',head:true}).eq('routing_state','waiting').is('dismissed_at',null).is('first_call_at',null);const n=w.count??0;
  const open=await db.from('inbound_alerts').select('id').eq('kind','waiting').is('resolved_at',null).limit(1);
  if(n>threshold&&!open.data?.length)await db.from('inbound_alerts').insert({kind:'waiting',waiting:n,detail:`${n} inbound prospects are waiting for a caller (alert above ${threshold})`});
  else if(n<=threshold&&open.data?.length)await db.from('inbound_alerts').update({resolved_at:new Date().toISOString()}).eq('id',open.data[0]!.id);
  return n>threshold;
}
