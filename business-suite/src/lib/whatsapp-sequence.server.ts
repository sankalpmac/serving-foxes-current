import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { whatsappSender, whatsappRequest, whatsappTemplates,recoverWhatsApp} from './whatsapp.server';
import {whatsappPhone} from './whatsapp';
import {whatsappSequence,sequenceDueAt,sequenceCanSend,renderSequenceTemplate} from './whatsapp-sequence';
import { assertContactOpen } from './contact-preferences.server';

export async function processWhatsAppSequence(db:SupabaseClient<Database>,onlyRun?:string){
 await recoverWhatsApp(db);
 const templates=await whatsappTemplates();
 // No enrollment is processed until the complete workbook has approval.
 if(whatsappSequence.some(item=>!templates.some(t=>t.name===item.name&&t.language==='en_GB'&&t.status==='APPROVED')))return {sent:0,waiting:'Meta approval'};
 const account=await db.from('whatsapp_account_state').select('paused').eq('id',1).maybeSingle();if(account.error)throw account.error;if(account.data?.paused)return {sent:0,waiting:'Account paused'};
 const claimed=onlyRun?await db.from('whatsapp_sequence_runs').update({state:'sending',claimed_at:new Date().toISOString()}).eq('id',onlyRun).eq('state','pending').lte('due_at',new Date().toISOString()).select('*'):await db.rpc('claim_whatsapp_sequence');
 if(claimed.error)throw claimed.error;let sentCount=0;
 for(const run of claimed.data){let started=false;
  const save=async(row:Database['public']['Tables']['whatsapp_sequence_runs']['Update'])=>{const r=await db.from('whatsapp_sequence_runs').update({...row,updated_at:new Date().toISOString()}).eq('id',run.id).eq('state','sending');if(r.error)throw r.error;};
  try{
   const [lead,agent,replies,pendingInbox]=await Promise.all([db.from('leads').select('phone,assigned_to').eq('id',run.lead_id).single(),db.from('profiles').select('status').eq('id',run.agent_id).single(),db.from('whatsapp_messages').select('id').eq('phone',run.phone).eq('direction','inbound').gte('occurred_at',run.started_at).limit(1),db.from('whatsapp_webhook_events').select('delivery_id').eq('event','whatsapp.message').is('processed_at',null).limit(1)]);
   if(lead.error||agent.error||replies.error||pendingInbox.error)throw new Error('Could not verify recipient and replies.');
   if(replies.data.length){await save({state:'stopped',last_error:'Prospect replied'});continue;}
   if(pendingInbox.data.length){await save({state:'pending',last_error:'Incoming replies awaiting processing'});continue;}
   if(agent.data.status!=='approved'||whatsappPhone(lead.data.phone)!==run.phone)throw new Error('Recipient or staff access changed.');
   if(lead.data.assigned_to!==run.agent_id){const permission=await db.rpc('is_manager',{_user_id:run.agent_id});if(permission.error||!permission.data)throw new Error('Lead assignment changed.');}
   const item=whatsappSequence[run.next_step];if(!item)throw new Error('Invalid sequence step.');
   const template=templates.find(t=>t.name===item.name&&t.language==='en_GB');if(!template)throw new Error('Template missing.');
   if(run.next_step>0){const previous=await db.from('whatsapp_messages').select('state').eq('sequence_run_id',run.id).eq('sequence_step',run.next_step-1).single();if(previous.error)throw previous.error;if(!sequenceCanSend(template.status,previous.data.state)){await save({state:previous.data.state==='failed'||previous.data.state==='unresolved'?'blocked':'pending',last_error:'Waiting for previous message delivery'});continue;}}
   const closingDate=new Date(sequenceDueAt(run.started_at,13)).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
   const rendered=renderSequenceTemplate(template,run.next_step,{clientName:run.client_name,agentName:run.agent_name,amount:run.amount,closingDate});
   const live=await db.from('whatsapp_sequence_runs').select('state').eq('id',run.id).single();if(live.error)throw live.error;if(live.data.state!=='sending')continue;
   const reservation=await db.from('whatsapp_messages').insert({lead_id:run.lead_id,phone:run.phone,direction:'outbound',body:rendered.body,template_name:item.name,sent_by:run.agent_id,sequence_run_id:run.id,sequence_step:run.next_step}).select('id').single();if(reservation.error)throw reservation.error;
   let response;
   await assertContactOpen(db,run.lead_id);
   started=true;
   try{response=await whatsappRequest('/messages',{messaging_product:'whatsapp',to:run.phone,type:'template',template:{name:item.name,language:{code:'en_GB'},components:rendered.components}},await whatsappSender(db,{use:'outbound_only'}));}catch(e){const message=e instanceof Error?e.message:'Unknown outcome';const r=await db.from('whatsapp_messages').update({state:message.startsWith('WhatsApp [')?'failed':'unresolved',error:{message}}).eq('id',reservation.data.id);if(r.error)throw r.error;throw e;}
   const providerId=response.messages?.[0]?.id;if(!providerId)throw new Error('Meta returned no message ID. Review before retrying.');
   const record=await db.from('whatsapp_messages').update({provider_id:providerId,state:'accepted'}).eq('id',reservation.data.id);if(record.error)throw record.error;
   const reconciled=await db.rpc('whatsapp_reconcile',{_provider_id:providerId});if(reconciled.error)throw reconciled.error;
   const next=run.next_step+1;
   await save(next===14?{state:'completed',next_step:14,last_error:null}:{state:'pending',next_step:next,due_at:sequenceDueAt(run.started_at,next),last_error:null});sentCount++;
  }catch(e){await save({state:started?'unresolved':'blocked',last_error:e instanceof Error?e.message:'WhatsApp follow-up failed'});}
 }
 return {sent:sentCount};
}