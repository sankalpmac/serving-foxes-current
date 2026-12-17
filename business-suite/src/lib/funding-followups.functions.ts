import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import content from './funding-followup-content.json';
import { whatsappRequest, whatsappTemplates } from './whatsapp.server';
import { z } from 'zod';

export const installFundingFollowups = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  const role=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});
  if(role.error||!role.data)throw new Error('Only admins configure follow-ups.');
  const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
  for(const item of content){
    const existing=await db.from('funding_sequence_steps').select('step').eq('step',item.step).maybeSingle();
    if(existing.error)throw existing.error;if(existing.data)continue;
    const saved=await db.from('email_templates').insert({kind:'funding',name:item.name,subject:item.subject,body:item.body,sort_order:item.step}).select('id').single();
    if(saved.error)throw saved.error;
    const step=await db.from('funding_sequence_steps').insert({step:item.step,template_id:saved.data.id,gap_days:item.gap_days,whatsapp_name:item.whatsapp_name,whatsapp_body:item.whatsapp_body});
    if(step.error)throw step.error;
  }
  const settings=await db.from('funding_sequence_settings').upsert({id:1,enabled:true,first_template_id:'1ca8686e-462f-405e-a464-3115470db6fa'},{onConflict:'id',ignoreDuplicates:true});
  if(settings.error)throw settings.error;
  return {ok:true};
});
export const submitFundingWhatsApp = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((v:unknown)=>z.object({step:z.number().int().min(1).max(13)}).parse(v))
 .handler(async({data,context})=>{
  const role=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});
  if(role.error||!role.data)throw new Error('Only admins submit templates.');
  const step=await context.supabase.from('funding_sequence_steps').select('*').eq('step',data.step).single();if(step.error)throw step.error;
  const t=step.data;const existing=(await whatsappTemplates()).find(x=>x.name===t.whatsapp_name);
  if(!existing)await whatsappRequest('/message_templates',{name:t.whatsapp_name,language:'en_GB',category:'MARKETING',components:[{type:'BODY',text:t.whatsapp_body,example:{body_text:[['Jane','Sample Company Ltd','Alex Jones']]}}]});
  const status=existing?.status||'PENDING';
  const r=await context.supabase.from('funding_sequence_steps').update({whatsapp_status:status}).eq('step',data.step);if(r.error)throw r.error;
  return {status};
 });