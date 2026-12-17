import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { insideWindow, renderFollowUp, SMS_STEPS, canonicalProcess, processInbox } from './follow-up-engine';
import { validBankCompanyNumber } from './whatsapp-outreach';
import { assertContactOpen, assertEmailFollowUpOpen } from './contact-preferences.server';
import { buildRawEmail, resolveSenderMailbox, sendRawEmail, loadEmailAttachments } from './gmail.server';
import { energyEmailHtml } from './energy-email-footer';
import { leadEmailAttachments, savedEmailAttachments } from './lead-email-attachments';
import { smsPhone, SMS_SENDER } from './sms-followups';
import { syncSmsInbox, twilioRequest } from './sms-followups.server';
import { templateParameters, whatsappPhone } from './whatsapp';
import { whatsappSender, whatsappRequest, whatsappTemplates } from './whatsapp.server';
import { syncLeadEmailReplies } from './lead-email-replies.server';
import { editableFollowUp, type FollowUpDraft } from './follow-up-draft';

type DB = SupabaseClient<Database>;
async function assertCalled(db: DB, leadId: string) {
  const called=await db.rpc('follow_up_eligible',{p_lead:leadId});
  if(called.error)throw called.error;
  if(!called.data)throw new Error('Not called yet');
}
export async function prepareFollowUp(db: DB, taskId: string, templateId?: string, draft?: FollowUpDraft) {
  const task = await db.from('follow_up_tasks').select('*').eq('id', taskId).single();
  if (task.error) throw task.error;
  const [enrolment, lead, settings] = await Promise.all([
    db.from('follow_up_enrolments').select('*').eq('id', task.data.enrolment_id).single(),
    db.from('leads').select('*').eq('id', task.data.lead_id).single(),
    db.from('follow_up_settings').select('*').eq('id', 1).single(),
  ]);
  if (enrolment.error) throw enrolment.error;
  if (lead.error) throw lead.error;
  if (settings.error) throw settings.error;
  await assertCalled(db,lead.data.id);
  const stage = await db.from('follow_up_steps').select('stage').eq('sequence_id', enrolment.data.sequence_id).eq('step', task.data.step).single();
  if (stage.error) throw stage.error;
  if(!lead.data.process)throw new Error('Choose a process before sending');
  const process=lead.data.process;
  let q = db.from('follow_up_templates').select('*').eq('product', process).eq('channel', task.data.channel).eq('active', true);
  q = templateId ? q.eq('id', templateId) : q.eq('step_stage',stage.data.stage).or(`step.is.null,step.eq.${task.data.step}`);
  const options = await q.order('created_at').order('id');
  if(options.error)throw options.error;
  const variants=options.data.filter(t=>t.step===task.data.step);
  const choice=templateId?options.data[0]:variants.length?variants[(task.data.step-1)%variants.length]:options.data[0];
  const template = {data:choice,error:options.error};
  if (template.error) throw template.error;
  if (!template.data) throw new Error('Choose an active template for this step in Follow-up settings.');
  if ((template.data.step!==null&&template.data.step !== task.data.step) || template.data.step_stage !== stage.data.stage) throw new Error('Choose a template for this step and stage.');
  if(task.data.channel==='whatsapp'){
    const mapping=await db.from('follow_up_whatsapp_stages').select('*').eq('product',process).eq('stage',stage.data.stage).maybeSingle();
    if(mapping.error)throw mapping.error;
    template.data.whatsapp_name=mapping.data?.template_name??'';
    if(mapping.data){template.data.whatsapp_parameters=mapping.data.parameters;template.data.language=mapping.data.language;}
  }
  const agent = await db.from('profiles').select('full_name,email,status').eq('id', enrolment.data.agent_id ?? '').single();
  if (agent.error) throw agent.error;
  if (agent.data.status !== 'approved' || lead.data.assigned_to !== enrolment.data.agent_id) throw new Error('Assigned member changed or is unavailable.');
  const supplied = enrolment.data.template_values;
  const custom: Record<string, string> = {};
  if (supplied && typeof supplied === 'object' && !Array.isArray(supplied)) for (const [k,v] of Object.entries(supplied)) if (typeof v === 'string') custom[k] = v;
  const values: Record<string,string> = { ...custom, name:lead.data.full_name,client_name:lead.data.full_name,agent_name:agent.data.full_name??agent.data.email,first_name:lead.data.full_name.split(' ')[0] ?? lead.data.full_name,company:lead.data.company ?? '',website:lead.data.website ?? '',caller_name:agent.data.full_name ?? agent.data.email,my_number:settings.data.my_number,booking_link:settings.data.booking_link };
  if(process==='account_opening'&&task.data.channel==='whatsapp'){
    const company=await db.from('new_companies').select('company_number,company_name').eq('lead_id',lead.data.id).limit(1);if(company.error)throw company.error;
    const number=company.data[0]?.company_number??custom['company_number']??'';if(!validBankCompanyNumber(number))throw new Error('A registered company number is needed; internal MANUAL IDs cannot be sent.');values['company_number']=number;values['company']=company.data[0]?.company_name??values['company']??'';
  }
  if(task.data.channel==='email'){const mapping=await db.from('follow_up_process_settings').select('email_inbox').eq('process',process).single();if(mapping.error)throw mapping.error;processInbox(mapping.data.email_inbox);}
  const edited=editableFollowUp(task.data.channel as import('./follow-up-engine').Channel,{subject:template.data.subject,body:template.data.body},draft);
  let subject = renderFollowUp(edited.subject, values);
  let body = renderFollowUp(edited.body, values);
  if (enrolment.data.product === 'funding' && !/subject to status and checks/i.test(body)) body += '\nFunding is subject to status and checks.';
  if (enrolment.data.product === 'energy' && !body.includes(`energy ${settings.data.energy_role}`)) body += task.data.channel === 'sms' ? ` SF energy ${settings.data.energy_role}.` : `\nServing Foxes acts as an energy ${settings.data.energy_role}. Any quoted figures must come from a current written comparison.`;
  if (task.data.channel === 'email') {
    if (!settings.data.company_legal_details.trim()) throw new Error('Company legal name and address must be configured before email sending.');
    if (!body.includes(settings.data.company_legal_details)) body += `\n\n${values['caller_name']}\n${settings.data.company_legal_details}`;
    if (!/reply STOP or unsubscribe/i.test(body)) body += '\nTo unsubscribe from all contact, reply STOP or unsubscribe.';
  } else if (task.data.channel === 'sms' && !/Reply STOP to opt out\./i.test(body)) body += '\nReply STOP to opt out.';
  if (/guaranteed approval|guarantee approval|protects your credit file|goes through the first time|speeds up.*approval|in an hour|in 10 minutes/i.test(subject + body)) throw new Error('Remove unsupported approval, credit-file or timing promises before sending.');
  if (/\{[a-z_]+\}/.test(subject + body)) throw new Error('Complete the prospect details before sending: '+[...new Set((subject+body).match(/\{[a-z_]+\}/g))].join(', '));
  if (task.data.channel === 'sms' && body.length > 160) throw new Error(`SMS is ${body.length} characters. Choose a shorter saved template (maximum 160 including the STOP line).`);
  return { task:task.data,enrolment:enrolment.data,lead:lead.data,settings:settings.data,template:template.data,agent:agent.data,values,subject,body };
}

export async function sendFollowUpTask(db: DB, taskId: string, automatic = false, templateId?: string, draft?: FollowUpDraft) {
  let reserved = false;
  try {
    const p = await prepareFollowUp(db, taskId, templateId,draft);
    const holidays=Array.isArray(p.settings.bank_holidays)?p.settings.bank_holidays.filter((v):v is string=>typeof v==='string'):[];
    if(!insideWindow(new Date().toISOString(),holidays,p.settings.send_window_start.slice(0,5),p.settings.send_window_end.slice(0,5)))throw new Error('Sending is available during UK working hours only.');
    if (p.task.channel === 'call_script') throw new Error('Log the call or mark the call task done.');
    let mailbox: { connectionKey: string | null } | undefined;
    let inboxAddress = '';
    let kind = '';
    let wa: ReturnType<typeof templateParameters> | undefined;
    const key = process.env['LOVABLE_API_KEY'];
    if (!key) throw new Error('Messaging connection is not configured.');
    if (p.task.channel === 'email') {
      const permission = await db.rpc('follow_up_email_allowed', {p_lead:p.lead.id,p_agent:p.enrolment.agent_id ?? ''});
      if (permission.error || !permission.data) throw new Error('Contact stopped.');
      const inbox = await db.from('follow_up_process_settings').select('*').eq('process',canonicalProcess(p.enrolment.product)).single();
      if (inbox.error) throw inbox.error;
      inboxAddress = processInbox(inbox.data.email_inbox);kind=inbox.data.email_kind||canonicalProcess(p.enrolment.product);
      mailbox = await resolveSenderMailbox(key,inboxAddress);
      if (!mailbox.connectionKey) throw new Error('The configured inbox is not connected.');
      await syncLeadEmailReplies(db,key);
      const health=await db.from('gmail_inbox_state').select('last_checked_at,last_error').eq('sender_email',inboxAddress.toLowerCase()).maybeSingle();
      if(health.error||!health.data?.last_checked_at||health.data.last_error||Date.now()-Date.parse(health.data.last_checked_at)>600000)throw new Error('Inbox reply check is not current; sending is paused.');
      if (p.template.legacy_template_id) {
        const already = await db.from('lead_emails').select('id').eq('lead_id',p.lead.id).eq('template_id',p.template.legacy_template_id).limit(1);
        if (already.error) throw already.error;
        if (already.data.length) throw new Error('This existing email template was already sent to this lead.');
      }
    }
    if (p.task.channel === 'whatsapp') {
      if (!p.template.whatsapp_name) throw new Error('No approved WhatsApp template');
      const account=await db.from('whatsapp_account_state').select('paused,reason').eq('id',1).maybeSingle();
      if(account.error)throw account.error;
      if(account.data?.paused)throw new Error(account.data.reason ?? 'WhatsApp account paused.');
      const previous = await db.from('follow_up_tasks').select('provider_id').eq('enrolment_id',p.enrolment.id).eq('channel','whatsapp').lt('step',p.task.step).not('provider_id','is',null).order('step',{ascending:false}).limit(1);
      if(previous.error)throw previous.error;
      const prevId=previous.data[0]?.provider_id;
      if(prevId){ const delivery=await db.from('whatsapp_messages').select('state').eq('provider_id',prevId).single();if(delivery.error)throw delivery.error;if(!['delivered','read'].includes(delivery.data.state))throw new Error('Waiting for delivery of the previous WhatsApp message.'); }
      const templateSender=await whatsappSender(db,{use:'lead',leadId:p.lead.id});
      const {loadWhatsAppNumber}=await import('./whatsapp-account.server');
      const approved=(await whatsappTemplates(templateSender.inbound?await loadWhatsAppNumber(templateSender.numberId):undefined)).find(t=>t.name===p.template.whatsapp_name&&t.language===p.template.language);
      if (!approved||approved.status!=='APPROVED') throw new Error(templateSender.inbound?'Template not approved on inbound account':'WhatsApp template not approved yet');
      const params = p.template.whatsapp_parameters;
      if (!Array.isArray(params) || params.some(v=>typeof v!=='string')) throw new Error('Configure WhatsApp parameter order.');
      wa=templateParameters(approved,params.map(v=>renderFollowUp(String(v),p.values)),p.lead,p.values['caller_name'] ?? '');
    }
    // Check SMS replies before any channel, not just SMS, whenever this prospect has an SMS run.
    if(p.enrolment.sms_run_id)await syncSmsInbox(db);
    if (p.task.channel === 'sms') {
      if (!p.enrolment.sms_run_id) throw new Error('Existing SMS consent is required.');
      const run=await db.from('sms_sequence_runs').select('*').eq('id',p.enrolment.sms_run_id).single();
      if(run.error)throw run.error;
      if(run.data.phone!==smsPhone(p.lead.phone) || run.data.agent_id!==p.enrolment.agent_id || !run.data.consent_note || !run.data.consent_at)throw new Error('SMS consent no longer matches this prospect.');
    }
    const claim=await db.rpc('follow_up_claim',{p_id:taskId,p_inbox:inboxAddress,p_template:p.template.id,p_body:wa?.body??p.body,p_subject:p.subject,p_automatic:automatic});
    if(claim.error)throw claim.error;
    if(!claim.data)return {sent:false};
    reserved=true;
    let providerId='';
    if(p.task.channel==='email'){
      if(!mailbox?.connectionKey || !p.lead.email)throw new Error('Inbox or recipient unavailable.');
      await assertContactOpen(db,p.lead.id);
      const live=await db.from('follow_up_enrolments').select('state').eq('id',p.enrolment.id).single();if(live.error||live.data?.state!=='active')throw new Error('Follow-up paused or stopped.');
      const files = p.template.legacy_template_id ? await db.from('email_templates').select('attachments').eq('id',p.template.legacy_template_id).single() : {data:null,error:null};
      if(files.error)throw files.error;
      const signed=await Promise.all(savedEmailAttachments(files.data?.attachments??[]).map(async f=>{if(f.path.split('/')[1]!==p.template.legacy_template_id)throw new Error('Attachment belongs to another template.');const u=await db.storage.from('email-template-files').createSignedUrl(f.path,60);if(u.error||!u.data)throw new Error('Attachment unavailable.');return {...f,url:u.data.signedUrl};}));
      const attachments=await loadEmailAttachments([...leadEmailAttachments(p.template.legacy_template_id),...signed]);
      await assertContactOpen(db,p.lead.id);
      const finalState=await db.from('follow_up_enrolments').select('state').eq('id',p.enrolment.id).single();if(finalState.error||finalState.data?.state!=='active')throw new Error('Follow-up stopped.');
      await assertCalled(db,p.lead.id);
      await assertEmailFollowUpOpen(db,p.lead.id);
      const sent=await sendRawEmail(key,mailbox.connectionKey,buildRawEmail({to:p.lead.email,fromName:p.settings.company_legal_details.split('\n')[0]??'Serving Foxes',fromEmail:inboxAddress,subject:p.subject,body:p.body,htmlBody:energyEmailHtml(p.body,kind),attachments}));providerId=sent.id;
      const log=await db.from('lead_emails').insert({lead_id:p.lead.id,kind,template_id:p.template.legacy_template_id,template_name:p.template.name,subject:p.subject,body:p.body,sender_email:inboxAddress,to_email:p.lead.email,gmail_message_id:sent.id,gmail_thread_id:sent.threadId,sent_by:p.enrolment.agent_id,sent_by_name:p.values['caller_name']??null,template_values:p.values,follow_up_task_id:p.task.id});if(log.error)throw log.error;
      const count=await db.from('follow_up_tasks').select('id',{head:true,count:'exact'}).eq('lead_id',p.lead.id).eq('channel','email').gt('step',1).not('provider_id','is',null);if(count.error)throw count.error;
      if(kind==='funding'||kind==='energy'){const stamp=kind==='funding'?{funding_email_sent_at:new Date().toISOString(),funding_email_sent_by:p.values['caller_name']??null,funding_email_count:count.count??0}:{energy_email_sent_at:new Date().toISOString(),energy_email_sent_by:p.values['caller_name']??null,energy_email_count:count.count??0};const update=await db.from('leads').update(stamp).eq('id',p.lead.id);if(update.error)throw update.error;}
    }else if(p.task.channel==='whatsapp'){
      if(!wa)throw new Error('WhatsApp template unavailable.');
      const phone=whatsappPhone(p.lead.phone);
      const log=await db.from('whatsapp_messages').insert({lead_id:p.lead.id,phone,direction:'outbound',body:wa.body,template_name:p.template.whatsapp_name,state:'sending',sent_by:p.enrolment.agent_id,follow_up_task_id:p.task.id}).select('id').single();if(log.error)throw log.error;
      await assertContactOpen(db,p.lead.id);
      const live=await db.from('follow_up_enrolments').select('state').eq('id',p.enrolment.id).single();if(live.error||live.data?.state!=='active')throw new Error('Follow-up paused or stopped.');
      await assertCalled(db,p.lead.id);
      const sent=await whatsappRequest('/messages',{messaging_product:'whatsapp',to:phone,type:'template',template:{name:p.template.whatsapp_name,language:{code:p.template.language},components:wa.components}},await whatsappSender(db,{use:'lead',leadId:p.lead.id}));providerId=sent.messages?.[0]?.id??'';if(!providerId)throw new Error('WhatsApp returned no message ID; review before retrying.');
      const save=await db.from('whatsapp_messages').update({provider_id:providerId,state:'accepted'}).eq('id',log.data.id);if(save.error)throw save.error;const reconcile=await db.rpc('whatsapp_reconcile',{_provider_id:providerId});if(reconcile.error)throw reconcile.error;
    }else{
      const slot=SMS_STEPS.findIndex(s=>s===p.task.step);
      const log=await db.from('sms_messages').insert({lead_id:p.lead.id,run_id:p.enrolment.sms_run_id,step:slot,phone:smsPhone(p.lead.phone),direction:'outbound',body:p.body,sent_by:p.enrolment.agent_id,follow_up_task_id:p.task.id}).select('id').single();if(log.error)throw log.error;
      await assertContactOpen(db,p.lead.id);
      const live=await db.from('follow_up_enrolments').select('state').eq('id',p.enrolment.id).single();if(live.error||live.data?.state!=='active')throw new Error('Follow-up paused or stopped.');
      await assertCalled(db,p.lead.id);
      const sent=await twilioRequest('/Messages.json',{To:smsPhone(p.lead.phone),From:SMS_SENDER,Body:p.body});providerId=sent.sid;if(!providerId)throw new Error('Twilio returned no message ID; review before retrying.');const save=await db.from('sms_messages').update({provider_id:providerId,state:sent.status??'accepted'}).eq('id',log.data.id);if(save.error)throw save.error;
    }
    const finish=await db.from('follow_up_tasks').update({status:'done',done_at:new Date().toISOString(),done_by:p.enrolment.agent_id,provider_id:providerId,result_note:p.task.channel==='email'?'Sent':'Accepted; delivery tracked in the channel inbox'}).eq('id',taskId);if(finish.error)throw finish.error;
    const event=await db.from('lead_events').insert({lead_id:p.lead.id,actor_id:p.enrolment.agent_id,type:'follow_up_engine',detail:`Step ${p.task.step} ${p.task.channel} sent`});if(event.error)throw event.error;
    return {sent:true};
  }catch(error){
    const note=error instanceof Error?error.message:'Follow-up unavailable';
    const save=await db.from('follow_up_tasks').update({status:reserved?'failed':'blocked',result_note:reserved?`${note} · Never retry automatically; review provider history.`:note}).eq('id',taskId).eq('status',reserved?'blocked':'due');
    if(save.error)throw save.error;
    throw error;
  }
}
export async function processFollowUpEngine(db:DB){
  const created=await db.rpc('advance_follow_ups');if(created.error)throw created.error;
  const settings=await db.from('follow_up_settings').select('auto_send_enabled,bank_holidays,send_window_start,send_window_end').eq('id',1).single();if(settings.error)throw settings.error;
  if(!settings.data.auto_send_enabled)return {created:created.data,sent:0};
  const holidays=Array.isArray(settings.data.bank_holidays)?settings.data.bank_holidays.filter((v):v is string=>typeof v==='string'):[];
  if(!insideWindow(new Date().toISOString(),holidays,settings.data.send_window_start.slice(0,5),settings.data.send_window_end.slice(0,5)))return {created:created.data,sent:0};
  const tasks=await db.from('follow_up_tasks').select('id').eq('status','due').is('reserved_at',null).neq('channel','call_script').lte('due_at',new Date().toISOString()).order('due_at').limit(2);if(tasks.error)throw tasks.error;
  let sent=0;for(const task of tasks.data){try{if((await sendFollowUpTask(db,task.id,true)).sent)sent++;}catch(error){console.error('Follow-up blocked:',error);}}
  return {created:created.data,sent};
}

/** Explicit Admin action only. Never called from a loader, scheduler or build check. */
export async function sendFollowUpTest(db:DB,templateId:string,userId:string,phone?:string){
 const [template,profile,settings]=await Promise.all([db.from('follow_up_templates').select('*').eq('id',templateId).single(),db.from('profiles').select('email,full_name').eq('id',userId).single(),db.from('follow_up_settings').select('*').eq('id',1).single()]);
 if(template.error)throw template.error;if(profile.error)throw profile.error;if(settings.error)throw settings.error;
 const t=template.data;const s=settings.data;const values={first_name:'Jane',name:'Jane Smith',company:'Example Ltd',website:'example.co.uk',caller_name:profile.data.full_name??'Team member',amount:'£25,000',supplier:'Example supplier',contract_end:'31 March',my_number:s.my_number,booking_link:s.booking_link};
 let body=renderFollowUp(t.body,values);const subject=renderFollowUp(t.subject,values);
 if(t.channel==='call_script')return {message:body};
 const key=process.env['LOVABLE_API_KEY'];if(!key)throw new Error('Messaging is not configured.');
 if(t.channel==='email'){
  if(!s.company_legal_details.trim())throw new Error('Save company legal name and address first.');
   const inbox=await db.from('follow_up_process_settings').select('email_inbox').eq('process',canonicalProcess(t.product)).single();if(inbox.error)throw inbox.error;
  const sender=processInbox(inbox.data.email_inbox);
  const mailbox=await resolveSenderMailbox(key,sender);if(!mailbox.connectionKey)throw new Error('Configured inbox is not connected.');
  body+=`\n\n${s.company_legal_details}\nReply STOP or unsubscribe to stop all contact.`;
  if(t.product==='funding')body+='\nFunding is subject to status and checks.';
  if(t.product==='energy')body+=`\nServing Foxes acts as an energy ${s.energy_role}.`;
  await sendRawEmail(key,mailbox.connectionKey,buildRawEmail({to:profile.data.email,fromEmail:sender,fromName:s.company_legal_details.split('\n')[0]??'Serving Foxes',subject:`[Test] ${subject}`,body,htmlBody:energyEmailHtml(body,t.product)}));return {message:'Test sent to your sign-in email.'};
 }
 // Text tests cannot target lead numbers. The Admin must explicitly identify their own phone.
 if(!phone)throw new Error('Enter your own phone number for this test.');
 const normal=smsPhone(phone);
 const match=await db.rpc('follow_up_test_phone_allowed',{p_phone:normal});if(match.error||!match.data)throw new Error('Tests cannot be sent to a lead phone number. Use your own separate test number.');
 if(t.channel==='sms'){
  if(t.product==='funding'&&!/subject to status and checks/i.test(body))body+=' Subject to status and checks.';
  if(t.product==='energy')body+=` SF energy ${s.energy_role}.`;
  body+=' Reply STOP to opt out.';if(body.length>160)throw new Error('Shorten the SMS to 160 characters including STOP.');
  await twilioRequest('/Messages.json',{To:normal,From:SMS_SENDER,Body:body});return {message:'SMS test sent to your confirmed test phone.'};
 }
 const approved=(await whatsappTemplates()).find(x=>x.name===t.whatsapp_name&&x.language===t.language);if(!approved)throw new Error('Configure an approved Meta template first.');
 if(!Array.isArray(t.whatsapp_parameters))throw new Error('Configure parameter order.');
 const wa=templateParameters(approved,t.whatsapp_parameters.map(v=>renderFollowUp(String(v),values)),{full_name:'Jane Smith',company:'Example Ltd',website:'example.co.uk'},values.caller_name);
 await whatsappRequest('/messages',{messaging_product:'whatsapp',to:whatsappPhone(normal),type:'template',template:{name:t.whatsapp_name,language:{code:t.language},components:wa.components}},await whatsappSender(db,{use:'outbound_only'}));return {message:'WhatsApp test accepted. Check your test phone for delivery.'};
}