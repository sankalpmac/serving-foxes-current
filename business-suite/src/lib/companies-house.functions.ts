import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { warmFlowLeadSchema } from './warm-flow';
export const addWarmFlowLead=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>warmFlowLeadSchema.parse(input)).handler(async({data,context})=>{
  const result=await context.supabase.rpc('add_warm_flow_lead',{p_company_name:data.company_name,p_full_name:data.full_name,p_phone:data.phone,p_email:data.email,p_website:data.website,p_company_number:data.company_number,p_notes:data.notes});
  if(result.error)throw new Error(result.error.message);
  return result.data;
});
const prefixes=z.array(z.string().trim().min(1).max(12).regex(/^[A-Za-z0-9 ]+$/)).max(100);
export const saveCompaniesHouseSettings=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>z.object({enabled:z.boolean(),daily_enrichment_cap:z.number().int().min(0).max(100000),sic_code_prefixes:prefixes,postcode_prefixes:prefixes,recheck_after_days:z.number().int().min(1).max(3650)}).parse(input)).handler(async({data,context})=>{
  const admin=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});
  if(admin.error||!admin.data)throw new Error('Only admins can change feed settings');
  const approved=await context.supabase.rpc('is_approved',{_user_id:context.userId});
  if(approved.error||!approved.data)throw new Error('Account approval required');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const initialized=await supabaseAdmin.from('ch_feed_settings').upsert({id:1},{onConflict:'id',ignoreDuplicates:true});
  if(initialized.error)throw new Error(initialized.error.message);
  const result=await context.supabase.from('ch_feed_settings').update(data).eq('id',1).select().single();
  if(result.error)throw new Error(result.error.message);return result.data;
});