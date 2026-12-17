import {createServerFn} from '@tanstack/react-start';
import {z} from 'zod';
import {requireSupabaseAuth} from '@/integrations/supabase/auth-middleware';
import {whatsappTemplates} from './whatsapp.server';
import {fundingAmount,whatsappPhone} from './whatsapp';
import {whatsappSequence} from './whatsapp-sequence';
import {checkBrochureWindow,sendCompanyBrochure} from './company-brochure.server';

export const startWhatsAppSequence=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((v:unknown)=>z.object({leadId:z.string().uuid(),clientName:z.string().trim().min(1).max(100).regex(/^[^\r\n{}]+$/),amount:z.string().min(1).max(30),consent:z.literal(true),attachBrochure:z.boolean().optional()}).parse(v))
 .handler(async({data,context})=>{
  const permission=await context.supabase.rpc('can_email_lead',{_lead_id:data.leadId});if(permission.error||!permission.data)throw new Error('You can only message permitted leads.');
  const company=await context.supabase.from('new_companies').select('company_number').eq('lead_id',data.leadId).limit(1);if(company.error)throw company.error;if(company.data?.length)throw new Error('New Companies uses its separate saved template, not this workbook sequence.');
  const [lead,profile,templates]=await Promise.all([context.supabase.from('leads').select('phone').eq('id',data.leadId).single(),context.supabase.from('profiles').select('full_name,status').eq('id',context.userId).single(),whatsappTemplates()]);
  if(lead.error||profile.error)throw new Error('Could not load lead and agent.');if(profile.data.status!=='approved')throw new Error('Approved access required.');
  if(whatsappSequence.some(item=>!templates.some(t=>t.name===item.name&&t.language==='en_GB'&&t.status==='APPROVED')))throw new Error('The workbook sequence is awaiting Meta approval. No messages have been sent.');
  const phone=whatsappPhone(lead.data.phone);const amount=fundingAmount(data.amount);
  const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
  if(data.attachBrochure)await checkBrochureWindow(db,phone);
  const run=await db.from('whatsapp_sequence_runs').insert({lead_id:data.leadId,phone,agent_id:context.userId,agent_name:profile.data.full_name||'Serving Foxes',client_name:data.clientName,amount}).select('id').single();
  if(run.error)throw new Error(run.error.code==='23505'?'This phone already has a sequence; stopped sequences cannot be restarted automatically.':run.error.message);
  const {processWhatsAppSequence}=await import('./whatsapp-sequence.server');const result=await processWhatsAppSequence(db,run.data.id);
  if(!result.sent)throw new Error('Sequence saved but not sent; check its status before trying again.');
  if(data.attachBrochure){try{await sendCompanyBrochure(db,data.leadId,phone,context.userId);}catch(e){throw new Error(`Sequence started, but the brochure was not confirmed. Do not restart the sequence. ${e instanceof Error?e.message:''}`);}}
  return {ok:true};
 });