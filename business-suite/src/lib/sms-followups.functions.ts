import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { SMS_LIMIT, smsDueAt, smsMessages, smsPhone } from './sms-followups';

export const previewSmsReminder=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>z.object({leadId:z.string().uuid()}).parse(v))
  .handler(async({data,context})=>{
    const permission=await context.supabase.rpc('can_email_lead',{_lead_id:data.leadId});if(permission.error||!permission.data)throw new Error('This prospect is not available to you.');
    const run=await context.supabase.from('sms_sequence_runs').select('id,messages,next_step,state,due_at,consent_at').eq('lead_id',data.leadId).eq('state','pending').order('created_at',{ascending:false}).limit(1).maybeSingle();if(run.error)throw run.error;
    if(!run.data?.consent_at || !Array.isArray(run.data.messages))throw new Error('No consented SMS is waiting.');
    const body=run.data.messages[run.data.next_step];if(typeof body!=='string')throw new Error('SMS template unavailable.');
    return {id:run.data.id,body,dueAt:run.data.due_at};
  });
export const sendSmsReminder=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>z.object({runId:z.string().uuid(),body:z.string().trim().min(1).max(1600).refine(v=>/Reply STOP to opt out\./i.test(v),'Keep the STOP opt-out line.')}).parse(v))
  .handler(async({data,context})=>{
    const run=await context.supabase.from('sms_sequence_runs').select('lead_id,messages,next_step').eq('id',data.runId).single();if(run.error)throw run.error;
    const permission=await context.supabase.rpc('can_email_lead',{_lead_id:run.data.lead_id});if(permission.error||!permission.data)throw new Error('This prospect is not available to you.');
    const original=Array.isArray(run.data.messages)?run.data.messages[run.data.next_step]:null;
    if(data.body!==original){const access=await context.supabase.rpc('can_edit_emails',{_user_id:context.userId});if(access.error||!access.data)throw new Error('Message editing is currently unavailable.');}
    const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {processSmsFollowups}=await import('./sms-followups.server');
    const result=await processSmsFollowups(supabaseAdmin,data.runId,data.body);
    if(!result.sent)throw new Error('SMS not sent. Check the due time, consent, replies and schedule state.');
    return {sent:true};
  });

export const startSmsFollowups = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>z.object({leadId:z.string().uuid(),start:z.string().datetime(),name:z.string().trim().min(1).max(100),company:z.string().trim().min(1).max(100),agent:z.string().trim().min(1).max(100),messages:z.array(z.string().trim().min(1).max(1600).refine(v=>/Reply STOP to opt out\./i.test(v),'Keep the STOP opt-out line.')).length(SMS_LIMIT),consent:z.literal(true),consentNote:z.string().trim().min(10).max(1000)}).parse(v))
  .handler(async({data,context})=>{
    const permitted = await context.supabase.rpc('can_email_lead',{_lead_id:data.leadId});
    if (permitted.error || !permitted.data) throw new Error('This prospect is not available for messaging.');
    const shared=await context.supabase.from('follow_up_enrolments').select('id,process').eq('lead_id',data.leadId).in('state',['active','paused']).maybeSingle();if(shared.error)throw shared.error;
    if(shared.data){
      const consent=await context.supabase.rpc('follow_up_record_consent',{p_enrolment:shared.data.id,p_channel:'sms',p_note:data.consentNote});if(consent.error)throw consent.error;
      return {id:shared.data.id,dueAt:data.start};
    }
    const [lead,company] = await Promise.all([context.supabase.from('leads').select('phone,last_call_outcome,follow_up_attempts,assigned_to').eq('id',data.leadId).single(),context.supabase.from('new_companies').select('company_number').eq('lead_id',data.leadId).limit(1)]);
    if (lead.error || company.error || !lead.data) throw new Error('Could not load prospect.');
    if (company.data?.length) throw new Error('New Companies uses its separate messages.');
    if (!lead.data.assigned_to) throw new Error('Assign this prospect before scheduling SMS.');
    const member = await context.supabase.from('profiles').select('status').eq('id',lead.data.assigned_to).single();
    if (member.error || member.data.status !== 'approved') throw new Error('The assigned member is unavailable.');
    if (!['interested','callback'].includes(lead.data.last_call_outcome ?? '')) throw new Error('This prospect has finished its follow-ups.');
    smsMessages({name:data.name,company:data.company,agent:data.agent});
    const due = smsDueAt(data.start,0);
    if (Date.parse(due) < Date.now() - 10*60*1000) throw new Error('Choose a start date from now onwards.');
    const {supabaseAdmin:db} = await import('@/integrations/supabase/client.server');
    const {syncSmsInbox} = await import('./sms-followups.server');
    await syncSmsInbox(db);
    const run = await db.from('sms_sequence_runs').insert({lead_id:data.leadId,agent_id:lead.data.assigned_to,phone:smsPhone(lead.data.phone),started_at:data.start,due_at:due,consent_note:data.consentNote,messages:data.messages}).select('id').single();
    if (run.error) throw new Error(run.error.code==='23505'?'This phone already has an SMS schedule.':run.error.message);
    let sentNow=false;
    if (Date.parse(due) <= Date.now()) { const {processSmsFollowups}=await import('./sms-followups.server'); sentNow=Boolean((await processSmsFollowups(db,run.data.id)).sent); }
    return {id:run.data.id,dueAt:due,sentNow};
  });