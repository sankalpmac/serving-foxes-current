import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { PRODUCTS } from './follow-up-engine';

export const catchUpFollowUps=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({product:z.enum(PRODUCTS),caller:z.string().uuid().optional(),cap:z.number().int().min(4).max(1000).default(40),confirm:z.boolean().default(false)}).parse(v)).handler(async({context,data})=>{
  const r=await context.supabase.rpc('follow_up_catchup',{p_product:data.product,...(data.caller?{p_caller:data.caller}:{}),p_cap:data.cap,p_confirm:data.confirm});if(r.error)throw r.error;
  if(data.confirm){const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const tasks=await supabaseAdmin.rpc('advance_follow_ups');if(tasks.error)throw tasks.error;}
  return r.data as {leads:number;working_days:number;task_cap:number;skipped:{reason:string}[]};
});
export const addFollowUpVariant=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({product:z.enum(PRODUCTS),stage:z.enum(['Intro','Bump','Value','Objection','Urgency','Breakup']),channel:z.enum(['email','whatsapp','sms','call_script']),subject:z.string().max(300),body:z.string().min(1).max(10000)}).parse(v)).handler(async({context,data})=>{const r=await context.supabase.rpc('follow_up_add_variant',{p_product:data.product,p_stage:data.stage,p_channel:data.channel,p_subject:data.subject,p_body:data.body});if(r.error)throw r.error;return r.data;});
export const saveFollowUpStage=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({product:z.enum(PRODUCTS),stage:z.string(),name:z.string().max(200),parameters:z.array(z.string().max(300)),language:z.string().default('en_GB')}).parse(v)).handler(async({context,data})=>{const r=await context.supabase.rpc('follow_up_save_stage',{p_product:data.product,p_stage:data.stage,p_name:data.name,p_parameters:data.parameters,p_language:data.language});if(r.error)throw r.error;return {ok:true};});

export const getFollowUpHub=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({bucket:z.enum(['today','overdue','upcoming','replied','blocked','all']).default('today'),page:z.number().int().min(0).default(0),leadId:z.string().uuid().optional(),process:z.enum(PRODUCTS).optional(),direction:z.enum(['inbound','outbound']).optional()}).parse(v)).handler(async({context,data})=>{
  const r=await context.supabase.rpc('follow_up_track_hub',{p_bucket:data.bucket,p_page:data.page,...(data.leadId?{p_lead:data.leadId}:{}),...(data.process?{p_process:data.process}:{}),...(data.direction?{p_direction:data.direction}:{})});if(r.error)throw r.error;return r.data;
});
export const enrolFollowUpLeads=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({ids:z.array(z.string().uuid()).min(1).max(500),product:z.enum(PRODUCTS),values:z.record(z.string(),z.string().max(300)).default({})}).parse(v)).handler(async({context,data})=>{
  const r=await context.supabase.rpc('enroll_leads',{lead_ids:data.ids,product:data.product});if(r.error)throw r.error;
  const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
  const ids=(r.data as {ids?:string[]}).ids??[];
  if(ids.length){const save=await db.from('follow_up_enrolments').update({template_values:data.values}).in('id',ids);if(save.error)throw save.error;}
  const tasks=await db.rpc('advance_follow_ups');if(tasks.error)throw tasks.error;
  return r.data;
});
export const followUpAction=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({id:z.string().uuid(),action:z.enum(['done','skip','pause','resume','stop']),note:z.string().max(1000).default('')}).parse(v)).handler(async({context,data})=>{
  const r=await context.supabase.rpc('follow_up_action',{p_id:data.id,p_action:data.action,p_note:data.note});if(r.error)throw r.error;return {ok:true};
});
export const rescheduleFollowUps=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({ids:z.array(z.string().uuid()).min(1).max(500),days:z.union([z.literal(1),z.literal(2),z.literal(7)])}).parse(v)).handler(async({context,data})=>{const r=await context.supabase.rpc('follow_up_reschedule',{p_ids:data.ids,p_days:data.days});if(r.error)throw r.error;return {changed:r.data};});
export const previewFollowUp=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({id:z.string().uuid(),templateId:z.string().uuid().optional()}).parse(v)).handler(async({context,data})=>{
  const task=await context.supabase.from('follow_up_tasks').select('lead_id').eq('id',data.id).single();if(task.error)throw task.error;
  const allowed=await context.supabase.rpc('can_email_lead',{_lead_id:task.data.lead_id});if(allowed.error||!allowed.data)throw new Error('This lead is not available to you.');
  const {prepareFollowUp}=await import('./follow-up-engine.server');const p=await prepareFollowUp(context.supabase,data.id,data.templateId);
  return {subject:p.subject,body:p.body,channel:p.task.channel,templateId:p.template.id,leadName:p.lead.full_name};
});
export const sendFollowUp=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({id:z.string().uuid(),templateId:z.string().uuid(),draft:z.object({subject:z.string().max(998),body:z.string().trim().min(1).max(10000)}).optional()}).parse(v)).handler(async({context,data})=>{
  const task=await context.supabase.from('follow_up_tasks').select('lead_id').eq('id',data.id).single();if(task.error)throw task.error;const allowed=await context.supabase.rpc('can_email_lead',{_lead_id:task.data.lead_id});if(allowed.error||!allowed.data)throw new Error('This lead is not available to you.');
  if(data.draft){const editing=await context.supabase.rpc('can_edit_emails',{_user_id:context.userId});if(editing.error||!editing.data)throw new Error('Message editing is currently unavailable. You can still send the saved message.');}
  const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const {sendFollowUpTask}=await import('./follow-up-engine.server');return sendFollowUpTask(db,data.id,false,data.templateId,data.draft);
});
export const getFollowUpConfiguration=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const [settings,sequences,steps,templates]=await Promise.all([context.supabase.from('follow_up_settings').select('*').eq('id',1).single(),context.supabase.from('follow_up_sequences').select('*'),context.supabase.from('follow_up_steps').select('*').order('step'),context.supabase.from('follow_up_templates').select('*').order('step').order('name')]);for(const r of [settings,sequences,steps,templates])if(r.error)throw r.error;return {settings:settings.data,sequences:sequences.data??[],steps:steps.data??[],templates:templates.data??[]};
});
export const saveFollowUpConfiguration=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({section:z.enum(['settings','step','template']),id:z.string().uuid().optional(),values:z.record(z.string(),z.unknown()),confirmAutomatic:z.boolean().default(false)}).parse(v)).handler(async({context,data})=>{
  const role=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});if(role.error||!role.data)throw new Error('Admin access required.');
  const r=await context.supabase.rpc('follow_up_save_configuration',{p_section:data.section,...(data.id?{p_id:data.id}:{}),p_values:data.values as never,p_confirm:data.confirmAutomatic});if(r.error)throw r.error;return {ok:true};
});
export const recordFollowUpConsent=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({id:z.string().uuid(),channel:z.enum(['sms','whatsapp']),note:z.string().trim().min(10).max(1000),consent:z.literal(true)}).parse(v)).handler(async({context,data})=>{const r=await context.supabase.rpc('follow_up_record_consent',{p_enrolment:data.id,p_channel:data.channel,p_note:data.note});if(r.error)throw r.error;return {ok:true};});
export const unblockFollowUp=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({id:z.string().uuid()}).parse(v)).handler(async({context,data})=>{const r=await context.supabase.rpc('follow_up_unblock',{p_task:data.id});if(r.error)throw r.error;return {ok:true};});
export const testFollowUpTemplate=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({id:z.string().uuid(),phone:z.string().max(30).optional()}).parse(v)).handler(async({context,data})=>{
 const role=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});if(role.error||!role.data)throw new Error('Admin access required.');
 const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const {sendFollowUpTest}=await import('./follow-up-engine.server');return sendFollowUpTest(db,data.id,context.userId,data.phone);
});