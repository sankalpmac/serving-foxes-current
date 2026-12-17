import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { whatsappSender, whatsappRequest, whatsappTemplates } from './whatsapp.server';
import { templateParameters, withinWhatsAppWindow } from './whatsapp';
import { assertContactOpen } from './contact-preferences.server';
import { fundingConfirmation } from './funding-whatsapp-confirmation';

export async function processFundingWhatsAppConfirmations(db: SupabaseClient<Database>) {
  const pending = await db.from('funding_whatsapp_confirmations').select('*').eq('state','pending').order('created_at').limit(3);
  if(pending.error)throw pending.error;
  if(!pending.data.length)return;
  const templates=await whatsappTemplates();
  const template=templates.find(t=>t.name===fundingConfirmation.name&&t.status==='APPROVED'&&t.language==='en_GB');
  if(!template)return;
  for(const row of pending.data){
    const [agent,inbound,account]=await Promise.all([db.from('profiles').select('full_name,status').eq('id',row.agent_id).single(),db.from('whatsapp_messages').select('occurred_at').eq('id',row.inbound_id).single(),db.from('whatsapp_account_state').select('paused').eq('id',1).maybeSingle()]);
    if(agent.error||inbound.error||account.error)throw new Error('Could not verify confirmation reply.');
    if(account.data?.paused)continue;
    if(agent.data.status!=='approved'||!agent.data.full_name)continue;
    if(!withinWhatsAppWindow(inbound.data.occurred_at))continue;
    const claimed=await db.from('funding_whatsapp_confirmations').update({state:'sending'}).eq('id',row.id).eq('state','pending').select('id');if(claimed.error)throw claimed.error;if(!claimed.data.length)continue;
    let dispatched=false;let messageId:string|undefined;
    try{
      await assertContactOpen(db,row.lead_id);
      const rendered=templateParameters(template,[agent.data.full_name],{},agent.data.full_name);
      const reserved=await db.from('whatsapp_messages').insert({lead_id:row.lead_id,phone:row.phone,direction:'outbound',body:rendered.body,template_name:template.name,sent_by:row.agent_id}).select('id').single();if(reserved.error)throw reserved.error;messageId=reserved.data.id;
      await assertContactOpen(db,row.lead_id);dispatched=true;
      const response=await whatsappRequest('/messages',{messaging_product:'whatsapp',to:row.phone,type:'template',template:{name:template.name,language:{code:'en_GB'},components:rendered.components}},await whatsappSender(db,{use:'outbound_only'}));
      const provider=response.messages?.[0]?.id;if(!provider)throw new Error('Confirmation reply outcome unknown.');
      const saved=await db.from('whatsapp_messages').update({provider_id:provider,state:'accepted'}).eq('id',messageId);if(saved.error)throw saved.error;
      const reconcile=await db.rpc('whatsapp_reconcile',{_provider_id:provider});if(reconcile.error)throw reconcile.error;
      const done=await db.from('funding_whatsapp_confirmations').update({state:'completed',error:null}).eq('id',row.id);if(done.error)throw done.error;
    }catch(error){
      const text=error instanceof Error?error.message:'Confirmation reply failed';const state=dispatched?'unresolved':'blocked';
      if(messageId){const saved=await db.from('whatsapp_messages').update({state:text.startsWith('WhatsApp [')?'failed':'unresolved',error:{message:text}}).eq('id',messageId);if(saved.error)throw saved.error;}
      const saved=await db.from('funding_whatsapp_confirmations').update({state,error:text}).eq('id',row.id);if(saved.error)throw saved.error;
    }
  }
}