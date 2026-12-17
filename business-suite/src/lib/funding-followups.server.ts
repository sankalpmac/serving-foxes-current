import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { resolveSenderMailbox, buildRawEmail, sendRawEmail, loadEmailAttachments } from './gmail.server';
import { renderTemplate, templateValues, isLikelyEmail } from './lead-email';
import { savedEmailAttachments } from './lead-email-attachments';
import {savedEmailContext} from './email-context';
import { nextFollowupAt } from './funding-followups';
import { assertContactOpen, assertEmailFollowUpOpen } from './contact-preferences.server';

export async function processFundingFollowups(db:SupabaseClient<Database>,apiKey:string){
 const inbox=await db.from('email_inboxes').select('sender_email,sender_name').eq('kind','funding').single();if(inbox.error)throw inbox.error;
 const mailbox=await resolveSenderMailbox(apiKey,inbox.data.sender_email);if(!mailbox.connectionKey)throw new Error('Funding inbox is not connected.');
 // A failed or stale reply sync must never allow a follow-up send.
 const health=await db.from('gmail_inbox_state').select('last_error,last_checked_at').eq('sender_email',inbox.data.sender_email.toLowerCase()).maybeSingle();if(health.error)throw health.error;
 if(!health.data?.last_checked_at||health.data.last_error||Date.now()-Date.parse(health.data.last_checked_at)>600000)throw new Error('Funding reply check is not current; follow-ups paused.');
 const claimed=await db.rpc('claim_funding_sequence');if(claimed.error)throw claimed.error;let sentCount=0;
 for(const run of claimed.data){let providerStarted=false;
  const save=async(row:Database['public']['Tables']['funding_sequence_runs']['Update'])=>{const r=await db.from('funding_sequence_runs').update(row).eq('id',run.id).eq('state','sending');if(r.error)throw r.error;};
  try{
   const [lead,step,me,replies]=await Promise.all([db.from('leads').select('id,full_name,company,website,email,assigned_to').eq('id',run.lead_id).single(),db.from('funding_sequence_steps').select('*').eq('step',run.next_step).single(),run.agent_id?db.from('profiles').select('status,full_name').eq('id',run.agent_id).single():Promise.resolve({data:null,error:null}),db.from('lead_email_replies').select('id').eq('lead_id',run.lead_id).eq('kind','funding').gte('received_at',run.started_at).limit(1)]);
   if(lead.error||step.error||me.error||replies.error)throw new Error('Could not load follow-up details.');
   if(replies.data?.length){await save({state:'stopped',last_error:'Customer replied'});continue;}
   if(!me.data||me.data.status!=='approved'||!isLikelyEmail(lead.data.email)||lead.data.email?.toLowerCase()!==run.recipient_email.toLowerCase())throw new Error('Sender approval or recipient details changed.');
   if(lead.data.assigned_to!==run.agent_id){const manager=await db.rpc('is_manager',{_user_id:run.agent_id??''});if(manager.error||!manager.data)throw new Error('Lead assignment changed.');}
   const template=await db.from('email_templates').select('*').eq('id',step.data.template_id).single();if(template.error)throw template.error;
   const already=await db.from('lead_emails').select('id').eq('lead_id',run.lead_id).eq('template_id',template.data.id).limit(1);if(already.error)throw already.error;if(already.data.length)throw new Error('This follow-up was already sent; review sequence.');
   const first=await db.from("lead_emails").select("template_values").eq("id",run.first_email_id).single();if(first.error)throw first.error;
   const values=savedEmailContext(run.template_values??first.data.template_values,templateValues(lead.data,run.agent_name));const subject=renderTemplate(template.data.subject,values);const body=renderTemplate(template.data.body,values);
   if(/[\r\n]/.test(subject)||/[{\[]/.test(subject)||/{\w+}|\[[^\]]+\]/.test(body))throw new Error('Unfinished template values; review before sending.');
   const files=await Promise.all(savedEmailAttachments(template.data.attachments).map(async f=>{if(f.path.split('/')[1]!==template.data.id)throw new Error('Invalid attachment.');const u=await db.storage.from('email-template-files').createSignedUrl(f.path,60);if(u.error)throw u.error;return {...f,url:u.data.signedUrl};}));
   const attachments=await loadEmailAttachments(files);
   const state=await db.from('funding_sequence_runs').select('state').eq('id',run.id).single();if(state.error)throw state.error;if(state.data.state!=='sending')continue;
   await assertContactOpen(db,run.lead_id);
   await assertEmailFollowUpOpen(db,run.lead_id);
   providerStarted=true;const sent=await sendRawEmail(apiKey,mailbox.connectionKey,buildRawEmail({to:run.recipient_email,fromName:inbox.data.sender_name,fromEmail:inbox.data.sender_email,subject,body,attachments}));
   const now=new Date().toISOString();const log=await db.from('lead_emails').insert({lead_id:run.lead_id,kind:'funding',template_id:template.data.id,template_name:template.data.name,sender_email:inbox.data.sender_email,to_email:run.recipient_email,subject,body,gmail_message_id:sent.id,gmail_thread_id:sent.threadId,sent_by:run.agent_id,sent_by_name:(values['caller_name']??run.agent_name),sent_at:now,template_values:values});if(log.error)throw log.error;
   const count=await db.from('lead_emails').select('id',{head:true,count:'exact'}).eq('lead_id',run.lead_id).eq('kind','funding');if(count.error)throw count.error;
   const stamp=await db.from('leads').update({funding_email_sent_at:now,funding_email_sent_by:(values['caller_name']??run.agent_name),funding_email_count:count.count??1}).eq('id',run.lead_id);if(stamp.error)throw stamp.error;
   const event=await db.from('lead_events').insert({lead_id:run.lead_id,type:'email_sent',detail:`Funding · ${template.data.name} · ${subject}`,actor_id:run.agent_id,actor_name:(values['caller_name']??run.agent_name)});if(event.error)throw event.error;
   if(run.next_step===13)await save({state:'completed',next_step:14,last_error:null});else{const next=await db.from('funding_sequence_steps').select('gap_days').eq('step',run.next_step+1).single();if(next.error)throw next.error;await save({state:'pending',next_step:run.next_step+1,due_at:nextFollowupAt(now,next.data.gap_days),last_error:null});}sentCount++;
  }catch(e){await save({state:providerStarted?'unresolved':'blocked',last_error:e instanceof Error?e.message:'Follow-up failed'});}
 }
 return {sent:sentCount};
}