import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { Database } from '@/integrations/supabase/types';
import { smsPhone, SMS_SENDER } from './sms-followups';
import { whatsappPhone } from './whatsapp';
import { syncSmsInbox, twilioRequest } from './sms-followups.server';
import { supportActionSchema, supportSmsBody, type SupportAction } from './support-actions';

type DB = SupabaseClient<Database>;
const contextSchema = z.object({ contact: z.object({ id: z.string().uuid(), phone: z.string().nullable() }), contact_open: z.boolean() });
async function contactContext(db: DB, id: string) {
  const result = await db.rpc('support_send_context', { p_contact: id });
  if (result.error) throw new Error(result.error.message);
  const data = contextSchema.parse(result.data);
  if (!data.contact_open) throw new Error('This contact opted out or is marked do-not-contact. Nothing sent.');
  return data;
}

export async function performSupportAction(db: DB, userId: string, input: SupportAction) {
  const data = supportActionSchema.parse(input);
  const initial = await contactContext(db, data.contactId); // Support RPC enforces Admin/Super Admin.
  const phone = smsPhone(`+${whatsappPhone(initial.contact.phone)}`);
  const profile = await db.from('profiles').select('voiso_user_id,status').eq('id', userId).single();
  if (profile.error || profile.data.status !== 'approved') throw new Error('Your account is not approved for Support actions.');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  let body = '';
  let consentNote: string | undefined;
  if (data.channel === 'sms') {
    body = supportSmsBody(data.body); consentNote = data.consentNote;
    await syncSmsInbox(supabaseAdmin); // Persist recent STOP replies before reserving any send.
  } else {
    if (!profile.data.voiso_user_id) throw new Error('Your Voiso agent is not linked. Ask Admin to set your phone agent.');
    const { voisoFetch } = await import('./voiso.functions');
    await voisoFetch(`/api/v4/users/${encodeURIComponent(profile.data.voiso_user_id)}`);
  }
  const reservation = await supabaseAdmin.rpc('support_reserve_action', { p_actor: userId, p_contact: data.contactId, p_channel: data.channel, p_phone: phone, p_body: body, ...(consentNote ? { p_consent_note: consentNote } : {}) });
  if (reservation.error || !reservation.data) throw new Error(reservation.error?.message ?? 'Could not reserve this action.');
  let started = false;
  let providerId: string | undefined;
  try {
    const final = await contactContext(db, data.contactId);
    if (final.contact.phone !== initial.contact.phone) throw new Error('Contact details changed. Reload before contacting them.');
    if (data.channel === 'sms') {
      started = true;
      const response = await twilioRequest('/Messages.json', { To: phone, From: SMS_SENDER, Body: body }) as { sid?: string };
      providerId = response.sid;
    } else {
      const { voisoFetch } = await import('./voiso.functions');
      started = true;
      const response = await voisoFetch('/api/v4/voice/calls', { method: 'POST', body: JSON.stringify({ user_id: profile.data.voiso_user_id, phone_number: phone.slice(1), source: { system: 'Serving Foxes Customer Support', account_id: data.contactId } }) });
      const id = response['call_id'] ?? response['id'];
      if (typeof id === 'string' || typeof id === 'number') providerId = String(id);
    }
    if (!providerId) throw new Error('The provider returned no reference. Check the business account before retrying.');
    const saved = await supabaseAdmin.rpc('support_finish_action', { p_reservation: reservation.data, p_provider_id: providerId, p_state: 'accepted' });
    if (saved.error) throw new Error('The provider accepted the action but history could not be saved. Do not retry; review the Support audit.');
    return { accepted: true, providerId };
  } catch (error) {
    const { VoisoRejected } = await import('./voiso.functions');
    const message = error instanceof Error ? error.message : 'The action failed.';
    const definite = !started || error instanceof VoisoRejected || /Twilio \[4\d\d\]/.test(message);
    const saved = await supabaseAdmin.rpc('support_finish_action', { p_reservation: reservation.data, p_state: definite && !providerId ? 'failed' : 'unknown', p_error: message, ...(providerId ? { p_provider_id: providerId } : {}) });
    if (saved.error) throw new Error('The action status needs review in the business account before retrying.');
    throw error;
  }
}

export async function readSupportActionHistory(db: DB, contactId: string) {
  // Read context first to verify Support permission, including for stopped contacts.
  const permission = await db.rpc('support_send_context', { p_contact: contactId });
  if (permission.error) throw new Error(permission.error.message);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  let syncError: string | null = null;
  try {
    await syncSmsInbox(supabaseAdmin);
    const pending = await supabaseAdmin.from('support_outreach_messages').select('id,provider_id').eq('channel', 'sms').in('state', ['accepted','sent','queued']).order('occurred_at').limit(5);
    if (pending.error) throw pending.error;
    for (const message of pending.data) {
      if (!message.provider_id) continue;
      const result = await twilioRequest(`/Messages/${encodeURIComponent(message.provider_id)}.json`) as { status?: string; error_message?: string | null };
      if (!result.status) throw new Error('SMS delivery status was unavailable.');
      const save = await supabaseAdmin.from('support_outreach_messages').update({ state: result.status, error: result.error_message ?? null }).eq('id', message.id);
      if (save.error) throw save.error;
    }
  } catch (error) {
    console.error('Support SMS inbox check failed:', error instanceof Error ? error.message : 'Unknown error');
    syncError = 'SMS reply or delivery checks are unavailable; saved history is shown. Sending will recheck the inbox.';
  }
  const history = await db.rpc('support_action_history', { p_contact: contactId });
  if (history.error) throw history.error;
  return { history: history.data, syncError };
}