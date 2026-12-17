import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { BILL_MAX_BYTES, BILL_REJECT_TEXT, REPLY_KEY, billMediaCheck, billStoragePath, fillWarmFlowReply, replyAction, replyBlockReason, CONCERN_KEY, yesDeliveryAction, type WarmFlowButton, concernBlockReason, concernByRules, concernCallerNote, concernFromButtonId, concernPayload, concernRouting, customerWindowOpen, holdExpired, type Concern } from './director-confirm';
import { classifyDirectorReply, dailyCap, directorCanSend, directorStopReason, directorTemplateParameters, firstNameFromCompaniesHouse, noReplyExpired, ukMobile } from './director-confirm';
import { insideInboundWindow, notOnWhatsApp } from './inbound';
import { whatsappMediaDownload, whatsappSender, whatsappRequest, whatsappTemplates, connectedQuality } from './whatsapp.server';
type DB=SupabaseClient<Database>;
const timeline=(db:DB,lead:string,detail:string)=>db.from('lead_events').insert({lead_id:lead,type:'director_confirm',detail,actor_name:'Warm Flow WhatsApp'});
const londonDay=(d=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London'}).format(d);

/** Queues one confirmation per pushed Warm Flow lead (phone + company unique). Writes only; never sends. */
export async function queueDirectorConfirmations(db:DB){
  const since=new Date(Date.now()-2*86400000).toISOString();
  const rows=await db.from('new_companies').select('company_number,company_name,contact_director_name,director_names,lead_id,leads!inner(id,phone,contact_stopped_at,created_at)').not('lead_id','is',null).gte('leads.created_at',since).limit(200);if(rows.error)throw rows.error;
  let queued=0;
  for(const r of rows.data){
    const lead=r.leads as unknown as {id:string;phone:string|null;contact_stopped_at:string|null};const phone=ukMobile(lead.phone);const number=(r.company_number??'').trim();
    if(!phone||!number)continue;
    const first=firstNameFromCompaniesHouse(r.contact_director_name??r.director_names?.[0]??null);
    const open=await db.rpc('lead_contact_open',{p_lead:lead.id});
    const blocked=lead.contact_stopped_at||open.error||!open.data;
    const ins=await db.from('director_confirmations').insert({lead_id:lead.id,phone,company_number:number,company_name:r.company_name,director_first_name:first,state:blocked?'blocked':'queued',note:blocked?'Contact stopped or opted out':null}).select('id');
    if(ins.error){if(ins.error.code==='23505')continue;throw ins.error;}
    await timeline(db,lead.id,blocked?'Director confirmation blocked · contact stopped or opted out':'Director confirmation WhatsApp queued');queued++;
  }
  return queued;
}

/** Sends queued confirmations inside the window, under the daily cap, stopping automatically on account problems. */
export async function sendDirectorConfirmations(db:DB,now=new Date()){
  const [s,inbound]=await Promise.all([db.from('director_confirm_settings').select('*').eq('id',1).single(),db.from('inbound_settings').select('window_start,window_end').eq('id',1).single()]);
  if(s.error)throw s.error;if(inbound.error)throw inbound.error;
  if(!s.data.enabled||s.data.paused_reason)return {sent:0,reason:s.data.paused_reason??'Switched off'};
  if(!insideInboundWindow(now,inbound.data.window_start,inbound.data.window_end))return {sent:0,reason:'Outside the send window'};
  const queued=await db.from('director_confirmations').select('*').eq('state','queued').order('queued_at').limit(100);if(queued.error)throw queued.error;
  if(!queued.data.length)return {sent:0,reason:'Nothing queued'};
  const account=await db.from('whatsapp_account_state').select('paused').eq('id',1).maybeSingle();
  const numbers=await db.from('whatsapp_numbers').select('*').eq('purpose','inbound');if(numbers.error)throw numbers.error;
  const number=numbers.data[0];if(!number?.active)return {sent:0,reason:'Inbound WhatsApp number inactive'};
  let quality:string|null=null;try{quality=await connectedQuality(number);}catch{/* treated by sender check */}
  const stop=directorStopReason({paused:!!account.data?.paused,quality,errorStreak:s.data.error_streak,errorLimit:s.data.error_limit});
  if(stop){await pause(db,stop);return {sent:0,reason:stop};}
  const templates=await whatsappTemplates(number);const t=templates.find(x=>x.name===s.data.template_name&&x.language===s.data.language);
  if(t?.status!=='APPROVED'){await db.from('director_confirmations').update({note:'Template not approved on inbound account'}).eq('state','queued');return {sent:0,reason:'Template not approved on inbound account'};}
  const dayStart=new Date(`${londonDay(now)}T00:00:00Z`).toISOString();
  const today=await db.from('director_confirmations').select('id',{head:true,count:'exact'}).gte('sent_at',dayStart);if(today.error)throw today.error;
  if(!s.data.ramp_started_on){await db.from('director_confirm_settings').update({ramp_started_on:londonDay(now)}).eq('id',1);}
  const cap=dailyCap({...s.data,ramp_started_on:s.data.ramp_started_on??londonDay(now)},londonDay(now));
  let sentToday=today.count??0,sent=0;
  for(const c of queued.data){
    let numberConnected=true;let sender;
    try{sender=await whatsappSender(db,{use:'director_confirm',leadId:c.lead_id,templateName:s.data.template_name});}catch(e){numberConnected=false;const why=e instanceof Error?e.message:'Not allowed';if(!/not connected/i.test(why)){await db.from('director_confirmations').update({state:'blocked',note:why}).eq('id',c.id);await timeline(db,c.lead_id,`Director confirmation blocked · ${why}`);continue;}}
    const reason=directorCanSend({enabled:true,numberConnected,approved:t?.status==='APPROVED',stopReason:null,sentToday,cap});
    if(reason)return {sent,reason};
    const open=await db.rpc('lead_contact_open',{p_lead:c.lead_id});if(open.error||!open.data){await db.from('director_confirmations').update({state:'blocked',note:'Contact stopped or opted out'}).eq('id',c.id);continue;}
    const lead=await db.from('leads').select('full_name,assigned_to').eq('id',c.lead_id).single();
    const agent=lead.data?.assigned_to?(await db.from('profiles').select('full_name').eq('id',lead.data.assigned_to).maybeSingle()).data?.full_name:null;
    const body=t.components.find(x=>x.type==='BODY')?.text??'';
    const params=directorTemplateParameters(body,{first:c.director_first_name||(lead.data?.full_name??'').split(' ')[0]||'there',sender:s.data.sender_name,agent:agent??s.data.sender_name,company:c.company_name??'your company',companyNumber:c.company_number});
    if(typeof params==='string'){await db.from('director_confirmations').update({state:'blocked',note:params}).eq('id',c.id);await timeline(db,c.lead_id,`Director confirmation blocked · ${params}`);continue;}
    const reserve=await db.from('director_confirmations').update({state:'sending'}).eq('id',c.id).eq('state','queued').select('id');if(reserve.error||!reserve.data.length)continue;
    try{
      const r=await whatsappRequest('/messages',{messaging_product:'whatsapp',to:c.phone,type:'template',template:{name:s.data.template_name,language:{code:s.data.language},components:[{type:'body',parameters:params.map(text=>({type:'text',text}))}]}},sender);
      const id=r.messages?.[0]?.id??null;
      if(!id){await db.from('director_confirmations').update({state:'unresolved',note:'No message ID returned; check before any resend'}).eq('id',c.id);continue;}
      await db.from('director_confirmations').update({state:'sent',provider_id:id,sent_at:new Date().toISOString()}).eq('id',c.id);
      await db.from('whatsapp_messages').insert({lead_id:c.lead_id,phone:c.phone,direction:'outbound',provider_id:id,body:`Template ${s.data.template_name}`,template_name:s.data.template_name,state:'accepted',whatsapp_number_id:sender!.numberId});
      await db.from('director_confirm_settings').update({error_streak:0}).eq('id',1);
      await timeline(db,c.lead_id,'Director confirmation WhatsApp sent');sent++;sentToday++;
    }catch(e){
      const msg=e instanceof Error?e.message:String(e);
      if(notOnWhatsApp(msg)){await db.from('director_confirmations').update({state:'not_on_whatsapp',note:'Not on WhatsApp'}).eq('id',c.id);await timeline(db,c.lead_id,'Director confirmation · Not on WhatsApp · stays in outbound');continue;}
      await db.from('director_confirmations').update({state:'failed',note:msg.slice(0,300)}).eq('id',c.id);await timeline(db,c.lead_id,'Director confirmation failed to send');
      const streak=s.data.error_streak+1;s.data.error_streak=streak;await db.from('director_confirm_settings').update({error_streak:streak}).eq('id',1);
      if(streak>=s.data.error_limit){await pause(db,'Repeated WhatsApp errors');return {sent,reason:'Repeated WhatsApp errors'};}
    }
  }
  return {sent,reason:null};
}
async function pause(db:DB,reason:string){
  await db.from('director_confirm_settings').update({paused_reason:reason,paused_at:new Date().toISOString()}).eq('id',1).is('paused_reason',null);
  console.error('Director confirmation paused:',reason);
}

/** No reply after the wait: record it once; nothing more is sent from this step. */
export async function sweepNoReply(db:DB,now=Date.now()){
  const s=await db.from('director_confirm_settings').select('no_reply_days').eq('id',1).single();if(s.error)throw s.error;
  const rows=await db.from('director_confirmations').select('id,lead_id,sent_at').in('state',['sent','delivered','read']).limit(200);if(rows.error)throw rows.error;
  for(const r of rows.data)if(noReplyExpired(r.sent_at,s.data.no_reply_days,now)){const u=await db.from('director_confirmations').update({state:'no_reply'}).eq('id',r.id).in('state',['sent','delivered','read']).select('id');if(u.data?.length)await timeline(db,r.lead_id,'No reply to director confirmation');}
}

/** Delivery statuses for confirmation messages; never moves backwards. */
export async function directorStatus(db:DB,providerId:string,status:string,at:string){
  if(status==='delivered')await db.from('director_confirmations').update({state:'delivered',delivered_at:at}).eq('provider_id',providerId).eq('state','sent');
  if(status==='read')await db.from('director_confirmations').update({state:'read',read_at:at}).eq('provider_id',providerId).in('state',['sent','delivered']);
}

/** Handles a reply from a number with an open director confirmation. Returns the outcome or null if none matched. */
export async function handleDirectorReply(db:DB,phone:string,text:string,buttonId:string|null=null,messageId:string|null=null){
  // Same WhatsApp message delivered twice: act once. A failed run deletes its mark so a retry can finish.
  if(messageId){const seen=await db.from('director_reply_messages').insert({message_id:messageId,phone});if(seen.error){if(seen.error.code==='23505')return 'duplicate' as const;throw seen.error;}}
  try{return await handleDirectorReplyOnce(db,phone,text,buttonId,messageId);}
  catch(e){if(messageId)await db.from('director_reply_messages').delete().eq('message_id',messageId);throw e;}
}
async function handleDirectorReplyOnce(db:DB,phone:string,text:string,buttonId:string|null,messageId:string|null){
  const waiting=await db.from('director_confirmations').select('*').eq('phone',phone).eq('state','confirmed').eq('concern_state','sent').order('concern_sent_at',{ascending:false}).limit(1);if(waiting.error)throw waiting.error;
  if(waiting.data[0]){if(!buttonId&&classifyDirectorReply(text)==='yes')return 'yes' as const;return handleConcernAnswer(db,waiting.data[0],text,buttonId,messageId);}
  const open=await db.from('director_confirmations').select('*').eq('phone',phone).in('state',['sent','delivered','read','no_reply']).order('sent_at',{ascending:false}).limit(1);if(open.error)throw open.error;
  const c=open.data[0];if(!c)return null;
  const outcome=classifyDirectorReply(text);const at=new Date().toISOString();const quoted=`“${text.slice(0,500)}”`;
  if(outcome==='optout'){
    await db.from('director_confirmations').update({state:'opted_out',reply_text:text,replied_at:at}).eq('id',c.id);
    const r=await db.rpc('record_contact_opt_out',{p_lead:c.lead_id,p_channel:'whatsapp',p_reason:`WhatsApp reply to director confirmation: ${text.slice(0,300)}`});if(r.error)throw r.error;
    await timeline(db,c.lead_id,`Director confirmation · opted out ${quoted} · all contact stopped`);return outcome;
  }
  if(outcome==='no'){await db.from('director_confirmations').update({state:'declined',reply_text:text,replied_at:at}).eq('id',c.id);await timeline(db,c.lead_id,`Director confirmation · replied No ${quoted} · stays outbound`);return outcome;}
  if(outcome==='other'){await db.from('director_confirmations').update({state:'other_reply',reply_text:text,replied_at:at}).eq('id',c.id);await db.from('leads').update({unread_reply_at:at}).eq('id',c.lead_id);await timeline(db,c.lead_id,`Director confirmation · reply ${quoted} · needs a person, stays outbound`);return outcome;}
  // Yes: convert to inbound and distribute like other inbound leads.
  await db.from('director_confirmations').update({state:'confirmed',reply_text:text,replied_at:at}).eq('id',c.id);
  const lead=await db.from('leads').update({follow_up_direction:'inbound',lead_source:'warm_flow_confirmed'}).eq('id',c.lead_id).select('id');if(lead.error)throw lead.error;
  const p=await db.rpc('follow_up_set_process',{p_lead:c.lead_id,p_process:'account_opening'});if(p.error)console.error('Director confirm process',p.error.message);
  await timeline(db,c.lead_id,`Director confirmed ${quoted} at ${new Date(at).toLocaleString('en-GB',{timeZone:'Europe/London'})} · now inbound · Account opening`);
  const s=await db.from('director_confirm_settings').select('*').eq('id',1).single();if(s.error)throw s.error;
  const hold=new Date(Date.now()+s.data.concern_wait_seconds*1000).toISOString();
  const item=await db.from('inbound_items').insert({lead_id:c.lead_id,source:'warm_flow_whatsapp',external_id:c.id,label:'Director confirmed',process:'account_opening',received_at:at,confirmed_at:at,company_number:c.company_number,director_name:c.director_first_name,customer_message:text,routing_state:'pending',whatsapp_status:'skipped',whatsapp_note:'Director confirmation already sent',whatsapp_replied_at:at,hold_until:hold}).select('id').single();
  if(item.error){
    if(item.error.code!=='23505')throw item.error;
    // Retry of an unfinished Yes: send only if the question was never reserved.
    const fresh=await db.from('director_confirmations').select('*').eq('id',c.id).single();if(fresh.error)throw fresh.error;
    if(yesDeliveryAction({messageSeen:false,concernState:fresh.data.concern_state})==='send')await sendConcernQuestion(db,fresh.data,s.data,at);
    return outcome;
  }
  const sent=await sendConcernQuestion(db,c,s.data,at);
  if(!sent){await db.from('inbound_items').update({hold_until:null}).eq('id',item.data.id);const {distributeInbound}=await import('./inbound.server');await distributeInbound(db,item.data.id);}
  else await timeline(db,c.lead_id,`Waiting up to ${s.data.concern_wait_seconds}s for their concern answer before sending to a caller`);
  await db.from('director_confirmations').update({converted_at:new Date().toISOString()}).eq('id',c.id);
  return outcome;
}

export async function processDirectorConfirmations(db:DB){
  const s=await db.from('director_confirm_settings').select('enabled').eq('id',1).single();if(s.error)throw s.error;
  await sweepNoReply(db);await releaseConcernHolds(db);await sweepConcernNoReply(db);
  if(!s.data.enabled)return {queued:0,sent:0};
  const queued=await queueDirectorConfirmations(db);const r=await sendDirectorConfirmations(db);
  return {queued,sent:r.sent};
}

type Confirmation=Database['public']['Tables']['director_confirmations']['Row'];
type Settings=Database['public']['Tables']['director_confirm_settings']['Row'];
const CONCERN_LABEL:Record<Concern,string>={energy:'Energy bills',account_opening:'Bank & payments',funding:'Funding'};
const PROCESS_NAME:Record<Concern,string>={energy:'Energy',account_opening:'Account opening (new business account)',funding:'Funding'};

/** Second message after Yes: interactive reply buttons, once per lead, only inside the 24-hour window. Returns true if sent. */
export async function sendConcernQuestion(db:DB,c:Confirmation,s:Settings,lastInboundAt:string,now=Date.now()){
  const [open,account]=await Promise.all([db.rpc('lead_contact_open',{p_lead:c.lead_id}),db.from('whatsapp_account_state').select('paused').eq('id',1).maybeSingle()]);
  let sender;let numberConnected=true;let refused:string|null=null;
  try{sender=await whatsappSender(db,{use:'director_concern',leadId:c.lead_id});}catch(e){const m=e instanceof Error?e.message:'Not allowed';if(/not connected/i.test(m))numberConnected=false;else refused=m;}
  const m=await db.from('warm_flow_messages').select('body,buttons,active').eq('key',CONCERN_KEY).maybeSingle();if(m.error)throw m.error;
  const buttons=(m.data?.buttons??[]) as unknown as WarmFlowButton[];
  const reason=refused??concernBlockReason({enabled:s.enabled,active:!!m.data?.active,numberConnected,paused:!!account.data?.paused||!!s.paused_reason,contactOpen:!open.error&&!!open.data,windowOpen:customerWindowOpen(lastInboundAt,now),alreadySent:!!c.concern_state,reply:'yes'});
  if(reason){await db.from('director_confirmations').update({concern_state:'blocked',concern_note:reason}).eq('id',c.id).is('concern_state',null);await timeline(db,c.lead_id,`Concern question not sent · ${reason}`);return false;}
  const reserve=await db.from('director_confirmations').update({concern_state:'sending'}).eq('id',c.id).is('concern_state',null).select('id');if(reserve.error||!reserve.data.length)return false;
  try{
    const r=await whatsappRequest('/messages',concernPayload(c.phone,m.data!.body,buttons),sender);
    const id=r.messages?.[0]?.id??null;
    if(!id){await db.from('director_confirmations').update({concern_state:'unresolved',concern_note:'No message ID returned; check before any resend'}).eq('id',c.id);return false;}
    await db.from('director_confirmations').update({concern_state:'sent',concern_provider_id:id,concern_sent_at:new Date().toISOString()}).eq('id',c.id);
    await db.from('whatsapp_messages').insert({lead_id:c.lead_id,phone:c.phone,direction:'outbound',provider_id:id,body:m.data!.body,state:'accepted',whatsapp_number_id:sender!.numberId});
    await timeline(db,c.lead_id,'Concern question sent on WhatsApp (Energy bills / Bank & payments / Funding)');return true;
  }catch(e){const m=e instanceof Error?e.message:String(e);await db.from('director_confirmations').update({concern_state:'failed',concern_note:m.slice(0,300)}).eq('id',c.id);await timeline(db,c.lead_id,'Concern question failed to send');return false;}
}

/** Answer to the concern question: button id first, then typed words (rules, AI, default Account opening). Opt-out always wins. */
export async function handleConcernAnswer(db:DB,c:Confirmation,text:string,buttonId:string|null,messageId:string|null=null){
  const at=new Date().toISOString();
  let choice:Concern|null=concernFromButtonId(buttonId);
  if(!choice){
    const rules=concernByRules(text);
    if(rules==='optout'){
      await db.from('director_confirmations').update({concern_state:'opted_out',concern_text:text,concern_answered_at:at}).eq('id',c.id);
      const r=await db.rpc('record_contact_opt_out',{p_lead:c.lead_id,p_channel:'whatsapp',p_reason:`WhatsApp reply: ${text.slice(0,300)}`});if(r.error)throw r.error;
      await timeline(db,c.lead_id,`Opted out on WhatsApp “${text.slice(0,300)}” · all contact stopped`);return 'optout' as const;
    }
    choice=rules;
    if(!choice){const {classifyIntent}=await import('./inbound-classification.server');const k=await classifyIntent(text,[{key:'energy',label:'Energy bills',keywords:[]},{key:'account_opening',label:'Bank, account, payments or card terminals',keywords:[]},{key:'funding',label:'Funding, loans or finance',keywords:[]}]);choice=(k==='default'?'account_opening':k) as Concern;}
  }
  // Backend first: answer, lead process/direction/source, inbound entry and timeline in one database transaction, once per WhatsApp message.
  const saved=await db.rpc('record_warm_flow_concern',{p_lead:c.lead_id,p_message_id:messageId??`${c.id}:concern`,p_button_id:buttonId??'',p_label:CONCERN_LABEL[choice],p_process:choice,p_source:buttonId&&concernFromButtonId(buttonId)?'button':'typed',p_text:text,p_note:concernCallerNote(choice) as string});
  if(saved.error)throw saved.error;if(!saved.data)return choice;
  await db.from('director_confirmations').update({concern_state:'answered',concern_choice:choice,concern_button_id:buttonId,concern_text:text,concern_answered_at:at}).eq('id',c.id);
  // Reply goes straight away; it never waits for a caller.
  try{await sendConcernReply(db,{...c,concern_choice:choice},choice);}catch(e){console.error('Warm Flow reply',e);}
  const item=await db.from('inbound_items').select('*').eq('lead_id',c.lead_id).eq('source','warm_flow_whatsapp').eq('external_id',c.id).maybeSingle();if(item.error)throw item.error;if(!item.data)return choice;
  await db.from('inbound_items').update({customer_message:`${item.data.customer_message??''}\nConcern: ${text}`.trim()}).eq('id',item.data.id);
  const route=concernRouting(item.data,choice);
  const {distributeInbound}=await import('./inbound.server');
  if(route==='distribute'){await db.from('inbound_items').update({hold_until:null}).eq('id',item.data.id);await distributeInbound(db,item.data.id);}
  else if(route==='reroute'){await db.from('inbound_items').update({routing_state:'pending',hold_until:null}).eq('id',item.data.id);await timeline(db,c.lead_id,`Moved to the ${PROCESS_NAME[choice]} callers (not called yet)`);await distributeInbound(db,item.data.id);}
  else if(route==='keep')await timeline(db,c.lead_id,`Caller kept (call already attempted) · they can change the process to ${PROCESS_NAME[choice]}`);
  return choice;
}

/** After the wait with no answer, held Warm Flow items go to the Account opening callers. Runs regardless of the switch. */
export async function releaseConcernHolds(db:DB,now=Date.now()){
  const rows=await db.from('inbound_items').select('id,lead_id,hold_until').eq('source','warm_flow_whatsapp').eq('routing_state','pending').not('hold_until','is',null).limit(100);if(rows.error)throw rows.error;
  const {distributeInbound}=await import('./inbound.server');
  for(const r of rows.data)if(holdExpired(r.hold_until,now)){const u=await db.from('inbound_items').update({hold_until:null}).eq('id',r.id).not('hold_until','is',null).select('id');if(u.data?.length){await timeline(db,r.lead_id,'No concern answer in time · sent to the Account opening callers');await distributeInbound(db,r.id);}}
}
/** No answer after the configured days: record once; nothing more is sent on WhatsApp. */
export async function sweepConcernNoReply(db:DB,now=Date.now()){
  const s=await db.from('director_confirm_settings').select('concern_no_reply_days').eq('id',1).single();if(s.error)throw s.error;
  const rows=await db.from('director_confirmations').select('id,lead_id,concern_sent_at').eq('concern_state','sent').limit(200);if(rows.error)throw rows.error;
  for(const r of rows.data)if(noReplyExpired(r.concern_sent_at,s.data.concern_no_reply_days,now)){const u=await db.from('director_confirmations').update({concern_state:'no_reply'}).eq('id',r.id).eq('concern_state','sent').select('id');if(u.data?.length)await timeline(db,r.lead_id,'No answer to the concern question · no more WhatsApp, stays with its caller');}
}

async function concernGate(db:DB,c:Confirmation,key:string,now=Date.now()){
  const [s,m,open,account,last]=await Promise.all([db.from('director_confirm_settings').select('enabled,paused_reason').eq('id',1).single(),db.from('warm_flow_messages').select('body,active').eq('key',key).maybeSingle(),db.rpc('lead_contact_open',{p_lead:c.lead_id}),db.from('whatsapp_account_state').select('paused').eq('id',1).maybeSingle(),db.from('director_confirmations').select('concern_answered_at,replied_at').eq('id',c.id).single()]);
  if(s.error)throw s.error;if(m.error)throw m.error;
  let sender;let numberConnected=true;let refused:string|null=null;
  try{sender=await whatsappSender(db,{use:'director_concern',leadId:c.lead_id});}catch(e){const x=e instanceof Error?e.message:'Not allowed';if(/not connected/i.test(x))numberConnected=false;else refused=x;}
  const lastIn=last.data?.concern_answered_at??last.data?.replied_at??null;
  const reason=refused??replyBlockReason({enabled:s.data.enabled,active:!!m.data?.active,numberConnected,paused:!!account.data?.paused||!!s.data.paused_reason,contactOpen:!open.error&&!!open.data,windowOpen:customerWindowOpen(lastIn,now)});
  return {reason,sender,body:m.data?.body??''};
}

/** One automatic reply for the chosen concern, once per lead. */
export async function sendConcernReply(db:DB,c:Confirmation,choice:Concern){
  const fresh=await db.from('director_confirmations').select('reply_state').eq('id',c.id).single();if(fresh.error)throw fresh.error;
  if(replyAction({messageSeen:false,replyState:fresh.data.reply_state})==='skip')return false;
  const g=await concernGate(db,c,REPLY_KEY[choice]);
  if(g.reason){await db.from('director_confirmations').update({reply_state:'blocked',reply_note:g.reason}).eq('id',c.id).is('reply_state',null);await timeline(db,c.lead_id,`Reply not sent · ${g.reason}`);return false;}
  const reserve=await db.from('director_confirmations').update({reply_state:'sending'}).eq('id',c.id).is('reply_state',null).select('id');if(reserve.error||!reserve.data.length)return false;
  const text=fillWarmFlowReply(g.body,{first_name:c.director_first_name,company:c.company_name});
  try{
    const r=await whatsappRequest('/messages',{messaging_product:'whatsapp',to:c.phone,type:'text',text:{body:text}},g.sender);
    const id=r.messages?.[0]?.id??null;
    if(!id){await db.from('director_confirmations').update({reply_state:'unresolved',reply_note:'No message ID returned; check before any resend'}).eq('id',c.id);return false;}
    await db.from('director_confirmations').update({reply_state:'sent',reply_provider_id:id,reply_sent_at:new Date().toISOString()}).eq('id',c.id);
    await db.from('whatsapp_messages').insert({lead_id:c.lead_id,phone:c.phone,direction:'outbound',provider_id:id,body:text,state:'accepted',whatsapp_number_id:g.sender!.numberId});
    await timeline(db,c.lead_id,`Reply sent on WhatsApp (${REPLY_KEY[choice]})`);return true;
  }catch(e){const m=e instanceof Error?e.message:String(e);await db.from('director_confirmations').update({reply_state:'failed',reply_note:m.slice(0,300)}).eq('id',c.id);await timeline(db,c.lead_id,'Reply failed to send');return false;}
}

/** Energy bill photo/PDF after the energy reply: stored privately, linked to the lead. Other files get one polite notice. */
export async function handleBillMedia(db:DB,phone:string,media:{id:string;mime_type?:string},messageId:string){
  const q=await db.from('director_confirmations').select('*').eq('phone',phone).eq('concern_choice','energy').order('concern_answered_at',{ascending:false}).limit(1);if(q.error)throw q.error;
  const c=q.data[0];if(!c)return null;
  const seen=await db.from('director_reply_messages').insert({message_id:messageId,phone});if(seen.error){if(seen.error.code==='23505')return 'duplicate' as const;throw seen.error;}
  try{
    const s=await db.from('director_confirm_settings').select('enabled').eq('id',1).single();if(s.error)throw s.error;if(!s.data.enabled)return 'off' as const;
    let reason=billMediaCheck(media.mime_type,1);let file:{mime:string;size:number;bytes:Uint8Array|null}|null=null;
    const numbers=await db.from('whatsapp_numbers').select('*').eq('purpose','inbound');if(numbers.error)throw numbers.error;const number=numbers.data[0];if(!number?.active||number.account_paused)return 'off' as const;
    if(!reason){file=await whatsappMediaDownload(media.id,BILL_MAX_BYTES,number);reason=billMediaCheck(file.mime,file.size)??(file.bytes?null:'too_large');}
    if(reason){await rejectBillOnce(db,c,reason);return 'rejected' as const;}
    const path=billStoragePath(c.lead_id,messageId,file!.mime);
    const up=await db.storage.from('lead-bills').upload(path,file!.bytes!,{contentType:file!.mime,upsert:false});if(up.error&&!/exists/i.test(up.error.message))throw up.error;
    const ins=await db.from('warm_flow_bills').insert({lead_id:c.lead_id,storage_path:path,mime_type:file!.mime,file_size:file!.size,whatsapp_message_id:messageId});if(ins.error&&ins.error.code!=='23505')throw ins.error;
    await db.from('leads').update({energy_bill_received_at:new Date().toISOString(),unread_reply_at:new Date().toISOString()}).eq('id',c.lead_id);
    await timeline(db,c.lead_id,'Energy bill received · open it from the lead (secure viewer)');
    return 'stored' as const;
  }catch(e){await db.from('director_reply_messages').delete().eq('message_id',messageId);throw e;}
}
async function rejectBillOnce(db:DB,c:Confirmation,why:string){
  const reserve=await db.from('director_confirmations').update({bill_reject_state:'sending'}).eq('id',c.id).is('bill_reject_state',null).select('id');
  await timeline(db,c.lead_id,`File not accepted as an energy bill (${why.replaceAll('_',' ')})`);
  if(reserve.error||!reserve.data?.length)return;
  const g=await concernGate(db,c,REPLY_KEY.energy);
  if(g.reason){await db.from('director_confirmations').update({bill_reject_state:'blocked'}).eq('id',c.id);return;}
  try{await whatsappRequest('/messages',{messaging_product:'whatsapp',to:c.phone,type:'text',text:{body:BILL_REJECT_TEXT}},g.sender);await db.from('director_confirmations').update({bill_reject_state:'sent'}).eq('id',c.id);}
  catch{await db.from('director_confirmations').update({bill_reject_state:'failed'}).eq('id',c.id);}
}
