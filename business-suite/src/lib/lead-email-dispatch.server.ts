import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/integrations/supabase/types';
import { buildRawEmail, resolveSenderMailbox, sendRawEmail, loadEmailAttachments } from './gmail.server';
import { savedEmailAttachments, leadEmailAttachments } from './lead-email-attachments';
import { brochureAttachments } from './company-brochure';
import { energyEmailHtml } from './energy-email-footer';
import { assertContactOpen } from './contact-preferences.server';
import { isLikelyEmail, LEAD_EMAIL_LABEL, type LeadEmailKind } from './lead-email';

type DB = SupabaseClient<Database>;
export async function dispatchLeadEmail(db: DB, apiKey: string, input: {
  leadId: string; kind: LeadEmailKind; templateId: string | null; templateName: string;
  subject: string; body: string; values: Json | null; attachBrochure: boolean;
  requesterId: string; requesterName: string | null; approvedBy?: string; senderEmail?: string | null;
}) {
  const [leadResult, inboxResult, templateResult, prior] = await Promise.all([
    db.from('leads').select('id,email').eq('id', input.leadId).single(),
    db.from('email_inboxes').select('sender_email,sender_name').eq('kind', input.kind).single(),
    input.templateId ? db.from('email_templates').select('attachments').eq('id', input.templateId).single() : Promise.resolve({ data: null, error: null }),
    input.templateId ? db.from('lead_emails').select('id').eq('lead_id', input.leadId).eq('template_id', input.templateId).limit(1) : Promise.resolve({ data: [], error: null }),
  ]);
  for (const r of [leadResult, inboxResult, templateResult, prior]) if(r.error) throw r.error;
  if (prior.data?.length) throw new Error(`"${input.templateName}" has already been sent to this lead.`);
  const to = leadResult.data?.email?.trim() ?? '';
  if (!isLikelyEmail(to)) throw new Error('This lead has no valid email address.');
  const sender = (input.senderEmail || inboxResult.data?.sender_email || '').trim().toLowerCase();
  if (!sender) throw new Error('The email inbox is not ready yet.');
  const mailbox = await resolveSenderMailbox(apiKey, sender);
  if (!mailbox.connectionKey) throw new Error(`Not sent: the ${LEAD_EMAIL_LABEL[input.kind]} inbox (${sender}) isn't connected.`.replace(`the ${LEAD_EMAIL_LABEL[input.kind]} inbox`, input.senderEmail ? 'the service inbox' : `the ${LEAD_EMAIL_LABEL[input.kind]} inbox`));
  const signed = await Promise.all(savedEmailAttachments(templateResult.data?.attachments ?? []).map(async f => {
    if(f.path.split('/')[1] !== input.templateId) throw new Error('Attachment does not belong to this template.');
    const result = await db.storage.from('email-template-files').createSignedUrl(f.path,60);
    if(result.error || !result.data) throw new Error('Attachment unavailable. Email not sent.');
    return {...f,url:result.data.signedUrl};
  }));
  const attachments = await loadEmailAttachments([...leadEmailAttachments(input.templateId), ...signed, ...brochureAttachments(input.attachBrochure)]);
  await assertContactOpen(db, input.leadId);
  const sent = await sendRawEmail(apiKey, mailbox.connectionKey, buildRawEmail({to, fromName:inboxResult.data?.sender_name ?? '',fromEmail:sender,subject:input.subject,body:input.body,htmlBody:energyEmailHtml(input.body,input.kind),attachments}));
  const now = new Date().toISOString();
  const log = await db.from('lead_emails').insert({lead_id:input.leadId,kind:input.kind,template_id:input.templateId,template_name:input.templateName,sender_email:sender,to_email:to,subject:input.subject,body:input.body,gmail_message_id:sent.id,gmail_thread_id:sent.threadId,sent_by:input.requesterId,sent_by_name:input.requesterName,sent_at:now,template_values:input.values});
  if(log.error) {
    console.error('Sent, but could not record the email:',log.error.message);
    if(input.approvedBy) throw new Error('Email was sent but its history could not be recorded. Do not resend; ask an admin to review.');
  }
  const {count} = await db.from('lead_emails').select('id',{count:'exact',head:true}).eq('lead_id',input.leadId).eq('kind',input.kind);
  const stamp = input.kind === 'funding' ? {funding_email_sent_at:now,funding_email_sent_by:input.requesterName,funding_email_count:count ?? 1} : {energy_email_sent_at:now,energy_email_sent_by:input.requesterName,energy_email_count:count ?? 1};
  await db.from('leads').update(stamp).eq('id',input.leadId);
  await db.from('lead_events').insert({lead_id:input.leadId,type:'email_sent',detail:`${LEAD_EMAIL_LABEL[input.kind]} · ${input.templateName} · ${input.subject}${input.approvedBy ? ` · approved by ${input.approvedBy}` : ''}`,actor_id:input.requesterId,actor_name:input.requesterName});
  return {ok:true as const,pendingApproval:false as const,sentTo:to,sentFrom:sender,sentAt:now};
}
