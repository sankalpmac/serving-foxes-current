import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { approvalNote, reviewedEmail } from './email-approval';

function validId(id:string) { if(!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Invalid request.'); return id; }

export const listEmailApprovals = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async ({context})=>{
  const permission = await context.supabase.rpc('is_email_approver',{_user_id:context.userId});
  if(permission.error || !permission.data) throw new Error('Only admins and Team Leaders can review emails.');
  const {supabaseAdmin:db} = await import('@/integrations/supabase/client.server');
  const [pending, history] = await Promise.all([
    db.from('email_send_approvals').select('*').eq('status','pending').order('created_at').limit(500),
    db.from('email_send_approvals').select('*').neq('status','pending').order('created_at',{ascending:false}).limit(100),
  ]);
  if(pending.error) throw pending.error; if(history.error) throw history.error;
  const rows = [...pending.data,...history.data];
  const leadIds = [...new Set(rows.map(r=>r.lead_id))];
  const templateIds = [...new Set(rows.flatMap(r=>r.template_id ? [r.template_id] : []))];
  const [leads, templates] = await Promise.all([
    leadIds.length ? db.from('leads').select('id,full_name,email,company').in('id',leadIds) : Promise.resolve({data:[],error:null}),
    templateIds.length ? db.from('email_templates').select('id,name,subject,body').in('id',templateIds) : Promise.resolve({data:[],error:null}),
  ]);
  if(leads.error) throw leads.error; if(templates.error) throw templates.error;
  return rows.map(r=>({...r,lead:leads.data?.find(l=>l.id===r.lead_id) ?? null,original:templates.data?.find(t=>t.id===r.template_id) ?? null}));
});

export const approveEmail = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((data:{id:string;subject?:string;body?:string})=>({id:validId(data.id),...(data.subject !== undefined ? {subject:data.subject} : {}),...(data.body !== undefined ? {body:data.body} : {})})).handler(async ({data,context})=>{
  const permission = await context.supabase.rpc('is_email_approver',{_user_id:context.userId});
  if(permission.error || !permission.data) throw new Error('Only admins and Team Leaders can approve emails.');
  const {supabaseAdmin:db} = await import('@/integrations/supabase/client.server');
  const me = await context.supabase.from('profiles').select('full_name,email').eq('id',context.userId).single();
  if(me.error) throw me.error;
  const name = me.data.full_name || me.data.email;
  const pending = await db.from('email_send_approvals').select('subject,body,review_note').eq('id',data.id).eq('status','pending').maybeSingle();
  if(pending.error) throw pending.error;
  if(!pending.data) throw new Error('Already handled by someone else');
  const final = reviewedEmail(pending.data,data,name);
  const claimed = await db.from('email_send_approvals').update({status:'approved',subject:final.subject,body:final.body,review_note:final.reviewNote,reviewed_by:context.userId,reviewed_by_name:name,reviewed_at:new Date().toISOString()}).eq('id',data.id).eq('status','pending').select('*').maybeSingle();
  if(claimed.error) throw claimed.error;
  const request = claimed.data;
  if(!request) throw new Error('Already handled by someone else');
  await db.from('app_notifications').update({read_at:new Date().toISOString()}).eq('ref_id',request.id).eq('type','email_approval_requested').is('read_at',null);
  const {notifyApprovalReviewed} = await import('./email-approval-notifications.server');
  try {
    const [lead,approved,manager,editAccess,template,company] = await Promise.all([
      db.from('leads').select('assigned_to').eq('id',request.lead_id).single(),
      db.rpc('is_approved',{_user_id:request.requested_by}),
      db.rpc('is_manager',{_user_id:request.requested_by}),
      db.rpc('can_edit_emails',{_user_id:request.requested_by}),
      request.template_id ? db.from('email_templates').select('owner_id,outreach_scope,kind').eq('id',request.template_id).single() : Promise.resolve({data:null,error:null}),
      db.from('new_companies').select('company_number').eq('lead_id',request.lead_id).limit(1),
    ]);
    for(const r of [lead,approved,manager,editAccess,template,company]) if(r.error) throw r.error;
    if(!approved.data || (!manager.data && lead.data?.assigned_to !== request.requested_by)) throw new Error('The requester no longer has access to this lead. Nothing sent.');
    if(!editAccess.data) throw new Error('The requester no longer has email editing access. Nothing sent.');
    const {canUsePersonalTemplate} = await import('./personal-email-templates');
    if(template.data && (!canUsePersonalTemplate(template.data.owner_id,request.requested_by) || template.data.kind !== request.kind)) throw new Error('The original template is no longer available to the requester.');
    const {SERVICE_EMAIL_NAME} = await import('./service-email');
    const isService = !request.template_id && request.template_name === SERVICE_EMAIL_NAME;
    if(company.data?.length && request.mode !== 'values' && !isService) throw new Error('Use the saved New Companies template.');
    if(template.data && template.data.outreach_scope !== (company.data?.length ? 'new_companies' : 'leads')) throw new Error('The template no longer matches this prospect group.');
    const apiKey = process.env['LOVABLE_API_KEY'];
    if(!apiKey) throw new Error('Email sending is not configured.');
    if(request.kind !== 'funding' && request.kind !== 'energy') throw new Error('Unknown email inbox.');
    const {dispatchLeadEmail} = await import('./lead-email-dispatch.server');
    const result = await dispatchLeadEmail(db,apiKey,{leadId:request.lead_id,kind:request.kind,templateId:request.template_id,templateName:request.template_name || 'Custom email',subject:request.subject,body:request.body,values:request.template_values,attachBrochure:request.attach_brochure,requesterId:request.requested_by,requesterName:request.requested_by_name,approvedBy:name,senderEmail:(request as {sender_email?:string|null}).sender_email ?? null});
    const recorded = await db.from('email_send_approvals').update({sent_at:result.sentAt}).eq('id',request.id);
    if(recorded.error) throw new Error('Email was sent but approval history could not be updated. Do not resend.');
    await notifyApprovalReviewed(db,request,'approved',final.notification);
    return result;
  } catch(error) {
    const message = error instanceof Error ? error.message : 'Email could not be sent. Ask an admin to check delivery before retrying.';
    await db.from('email_send_approvals').update({status:'failed',error:message}).eq('id',request.id);
    await notifyApprovalReviewed(db,request,'failed',message);
    throw new Error(message);
  }
});

export const rejectEmail = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((data:{id:string;note?:string})=>({id:validId(data.id),note:approvalNote(data.note)})).handler(async ({data,context})=>{
  const permission = await context.supabase.rpc('is_email_approver',{_user_id:context.userId});
  if(permission.error || !permission.data) throw new Error('Only admins and Team Leaders can reject emails.');
  const {supabaseAdmin:db} = await import('@/integrations/supabase/client.server');
  const me = await context.supabase.from('profiles').select('full_name,email').eq('id',context.userId).single();
  if(me.error) throw me.error;
  const result = await db.from('email_send_approvals').update({status:'rejected',review_note:data.note,reviewed_by:context.userId,reviewed_by_name:me.data.full_name || me.data.email,reviewed_at:new Date().toISOString()}).eq('id',data.id).eq('status','pending').select('id,requested_by,subject').maybeSingle();
  if(result.error) throw result.error;
  if(!result.data) throw new Error('Already handled by someone else');
  const {notifyApprovalReviewed} = await import('./email-approval-notifications.server');
  await notifyApprovalReviewed(db,result.data,'rejected',data.note);
  return {ok:true};
});

export const cancelEmailApproval = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((data:{id:string})=>({id:validId(data.id)})).handler(async ({data,context})=>{
  const {supabaseAdmin:db} = await import('@/integrations/supabase/client.server');
  const result = await db.from('email_send_approvals').update({status:'cancelled'}).eq('id',data.id).eq('requested_by',context.userId).eq('status','pending').select('id').maybeSingle();
  if(result.error) throw result.error;
  if(!result.data) throw new Error('Only your own pending request can be cancelled.');
  await db.from('app_notifications').update({read_at:new Date().toISOString()}).eq('ref_id',result.data.id).eq('type','email_approval_requested').is('read_at',null);
  return {ok:true};
});
