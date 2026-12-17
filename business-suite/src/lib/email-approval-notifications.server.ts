import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { ATTENDANCE_SENDER } from './attendance-check.server';
import { buildRawEmail, resolveSenderMailbox, sendRawEmail } from './gmail.server';

type DB = SupabaseClient<Database>;
export async function notifyApprovalRequested(db: DB, apiKey: string, request: {id:string;requested_by_name:string|null}, leadName:string) {
  const roles = await db.from('user_roles').select('user_id').in('role',['admin','senior_consultant']);
  if(roles.error) throw roles.error;
  const ids = [...new Set((roles.data ?? []).map(r=>r.user_id))];
  if(!ids.length) return;
  const profiles = await db.from('profiles').select('id,email,notification_email').in('id',ids).eq('status','approved');
  if(profiles.error) throw profiles.error;
  const body = `${request.requested_by_name || 'A team member'} edited an email to ${leadName}`;
  const inserted = await db.from('app_notifications').insert((profiles.data ?? []).map(p=>({user_id:p.id,type:'email_approval_requested',title:'Email awaiting approval',body,link:'/approvals',ref_id:request.id})));
  if(inserted.error) throw inserted.error;
  // Notification delivery must never undo an accepted request.
  try {
    const mailbox = await resolveSenderMailbox(apiKey,ATTENDANCE_SENDER);
    if(!mailbox.connectionKey) return;
    for(const p of profiles.data ?? []) {
      try { await sendRawEmail(apiKey,mailbox.connectionKey,buildRawEmail({to:p.notification_email?.trim() || p.email,fromName:'Serving Foxes HR',fromEmail:ATTENDANCE_SENDER,subject:'Email awaiting approval',body:`${body}.\n\nReview: https://servingfoxes.blankedge.co/approvals`})); }
      catch { console.error('Approval notification email could not be delivered.'); }
    }
  } catch { console.error('Approval notification inbox unavailable.'); }
}
export async function notifyApprovalReviewed(db:DB, request:{id:string;requested_by:string;subject:string}, status:'approved'|'rejected'|'failed', note:string|null) {
  const marked = await db.from('app_notifications').update({read_at:new Date().toISOString()}).eq('ref_id',request.id).eq('type','email_approval_requested').is('read_at',null);
  if(marked.error) console.error('Could not mark approval notifications as read.');
  const result = await db.from('app_notifications').insert({user_id:request.requested_by,type:status === 'rejected' ? 'email_rejected' : status === 'failed' ? 'email_failed' : 'email_approved',title:status === 'approved' ? 'Email approved and sent' : status === 'rejected' ? 'Email rejected' : 'Approved email could not be sent',body:`${status === 'rejected' ? `Your email "${request.subject}" was rejected.` : request.subject}${note ? ` · ${note}` : ''}`,link:'/reminders',ref_id:request.id});
  if(result.error) console.error('Could not notify email requester.');
}
