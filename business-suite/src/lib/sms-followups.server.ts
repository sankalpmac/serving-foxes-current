import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { SMS_SENDER, smsDueAt, smsPhone, smsRunCanSend, smsSequenceComplete } from './sms-followups';
import { assertContactOpen } from './contact-preferences.server';

export async function twilioRequest(path: string, body?: Record<string, string>) {
  const key = process.env['TWILIO_API_KEY'];
  const gateway = process.env['LOVABLE_API_KEY'];
  if (!key || !gateway) throw new Error('Twilio connection is unavailable.');
  const response = await fetch(`https://connector-gateway.lovable.dev/twilio${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${gateway}`, 'X-Connection-Api-Key': key, ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    ...(body ? { body: new URLSearchParams(body) } : {}),
    signal: AbortSignal.timeout(15000),
  });
  const text = await response.text();
  if (!response.ok) { console.error(`Twilio [${response.status}]: ${text}`); throw new Error(`Twilio [${response.status}]: ${text}`); }
  return JSON.parse(text);
}

// Polling authenticated Twilio records avoids requiring an unavailable webhook signing credential.
export async function syncSmsInbox(db: SupabaseClient<Database>) {
  const result = await twilioRequest(`/Messages.json?PageSize=100&To=${encodeURIComponent(SMS_SENDER)}`);
  if (result.next_page_uri) throw new Error('SMS inbox backlog needs review; automatic sending paused.');
  for (const message of result.messages ?? []) {
    if (message.direction !== 'inbound' || message.to !== SMS_SENDER) continue;
    // Verification services may use alphanumeric sender IDs. They are not
    // callable customer numbers and must not prevent reading real STOP replies.
    if (typeof message.from !== 'string' || !/^\+?[1-9]\d{7,14}$/.test(message.from)) continue;
    const phone = smsPhone(message.from);
    const found = await db.from('sms_sequence_runs').select('lead_id').eq('phone', phone).maybeSingle();
    if (found.error) throw found.error;
    const save = await db.from('sms_messages').upsert({ provider_id: message.sid, lead_id: found.data?.lead_id ?? null, phone, direction: 'inbound', body: message.body ?? '', state: 'received', occurred_at: new Date(message.date_sent ?? message.date_created).toISOString() }, { onConflict: 'provider_id', ignoreDuplicates: true });
    if (save.error) throw save.error;
  }
  const pending = await db.from('sms_messages').select('id,provider_id').eq('direction', 'outbound').in('state', ['queued','accepted','sending','sent']).limit(5);
  if (pending.error) throw pending.error;
  for (const row of pending.data) {
    if (!row.provider_id) continue;
    const message = await twilioRequest(`/Messages/${encodeURIComponent(row.provider_id)}.json`);
    const save = await db.from('sms_messages').update({ state: message.status, error: message.error_message ?? null }).eq('id', row.id);
    if (save.error) throw save.error;
  }
}

export async function processSmsFollowups(db: SupabaseClient<Database>, onlyRun?: string, editedBody?: string) {
  const work = await db.from('sms_sequence_runs').select('id').in('state',['pending','sending']).limit(1);
  if (work.error) throw work.error;
  if (!work.data.length) return {sent:0};
  await syncSmsInbox(db); // Fail closed if incoming STOP/replies cannot be checked.
  const claimed = onlyRun ? await db.from('sms_sequence_runs').update({state:'sending',claimed_at:new Date().toISOString()}).eq('id',onlyRun).eq('state','pending').lte('due_at',new Date().toISOString()).select('*') : await db.rpc('claim_sms_sequence');
  if (claimed.error) throw claimed.error;
  let sent = 0;
  for (const run of claimed.data) {
    let sending = false;
    const save = async (row: Database['public']['Tables']['sms_sequence_runs']['Update']) => {
      const result = await db.from('sms_sequence_runs').update({ ...row, updated_at: new Date().toISOString() }).eq('id',run.id).eq('state','sending');
      if (result.error) throw result.error;
    };
    try {
      const history = await db.from('sms_messages').select('id', {count:'exact',head:true}).eq('direction','outbound').not('provider_id','is',null).or(`lead_id.eq.${run.lead_id},phone.eq.${run.phone}`);
      if (history.error) throw history.error;
      const sentCount = history.count ?? 0;
      if (smsSequenceComplete(run.next_step,sentCount)) { await save({state:'completed',last_error:null}); continue; }
      const [lead, replies, agent, emails, whatsapp, lemlist] = await Promise.all([
        db.from('leads').select('phone,last_call_outcome,follow_up_attempts,assigned_to').eq('id',run.lead_id).single(),
        db.from('sms_messages').select('id').eq('phone',run.phone).eq('direction','inbound').gte('occurred_at',run.created_at).limit(1),
        db.from('profiles').select('status').eq('id',run.agent_id).single(),
        db.from('lead_email_replies').select('id').eq('lead_id',run.lead_id).in('classification',['positive','amber']).gte('received_at',run.created_at).limit(1),
        db.from('whatsapp_messages').select('id').eq('lead_id',run.lead_id).eq('direction','inbound').gte('occurred_at',run.created_at).limit(1),
        db.from('lemlist_replies').select('id').eq('lead_id',run.lead_id).gte('received_at',run.created_at).limit(1),
      ]);
      for (const r of [lead,replies,agent,emails,whatsapp,lemlist]) if (r.error) throw r.error;
      if (!lead.data || !agent.data) throw new Error('Prospect unavailable.');
      const open = await db.rpc('lead_contact_open',{p_lead:run.lead_id});
      if (open.error) throw open.error;
      if (!smsRunCanSend(lead.data.last_call_outcome,lead.data.follow_up_attempts,open.data,Boolean(replies.data?.length || emails.data?.length || whatsapp.data?.length || lemlist.data?.length))) { await save({state:'stopped',last_error:'Customer replied or follow-up cycle ended'}); continue; }
      if (agent.data.status !== 'approved' || lead.data.assigned_to !== run.agent_id || smsPhone(lead.data.phone) !== run.phone) throw new Error('Recipient or assigned member changed.');
      if (!run.consent_at || !run.consent_note?.trim()) throw new Error('Explicit SMS consent is required.');
      const messages = run.messages;
      if (!Array.isArray(messages) || typeof messages[run.next_step] !== 'string') throw new Error('SMS template missing.');
      const body = editedBody ?? String(messages[run.next_step]);
      if (!body.trim() || body.length>1600 || !/Reply STOP to opt out\./i.test(body)) throw new Error('Keep the SMS text and STOP opt-out line, within 1,600 characters.');
      const reserved = await db.from('sms_messages').insert({lead_id:run.lead_id,run_id:run.id,step:run.next_step,phone:run.phone,direction:'outbound',body,sent_by:run.agent_id}).select('id').single();
      if (reserved.error) throw reserved.error;
      await assertContactOpen(db,run.lead_id);
      const live = await db.from('sms_sequence_runs').select('state').eq('id',run.id).single();
      if (live.error) throw live.error;
      if (live.data.state !== 'sending') continue;
      sending = true;
      const response = await twilioRequest('/Messages.json',{To:run.phone,From:SMS_SENDER,Body:body});
      if (!response.sid) throw new Error('Twilio returned no message ID; check before retrying.');
      const record = await db.from('sms_messages').update({provider_id:response.sid,state:response.status ?? 'accepted'}).eq('id',reserved.data.id);
      if (record.error) throw record.error;
      const next = run.next_step+1;
      await save(smsSequenceComplete(next,sentCount+1) ? {state:'completed',next_step:next,last_error:null} : {state:'pending',next_step:next,due_at:smsDueAt(run.started_at,next),last_error:null});
      sent++;
    } catch (error) { await save({state:sending?'unresolved':'blocked',last_error:error instanceof Error?error.message:'SMS paused'}); }
  }
  return {sent};
}