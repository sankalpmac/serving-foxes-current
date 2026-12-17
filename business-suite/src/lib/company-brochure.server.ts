import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { brochureWhatsAppPayload, companyBrochure } from './company-brochure';
import { whatsappSender, whatsappRequest } from './whatsapp.server';
import { assertContactOpen } from './contact-preferences.server';

export async function checkBrochureWindow(db: SupabaseClient<Database>, phone: string) {
  const inbound = await db.from('whatsapp_messages').select('occurred_at').eq('phone', phone).eq('direction', 'inbound').order('occurred_at', { ascending: false }).limit(1);
  if (inbound.error) throw inbound.error;
  return brochureWhatsAppPayload(phone, inbound.data[0]?.occurred_at ?? null);
}

export async function sendCompanyBrochure(db: SupabaseClient<Database>, leadId: string, phone: string, userId: string) {
  const payload = await checkBrochureWindow(db, phone);
  const reservation = await db.from('whatsapp_messages').insert({ lead_id: leadId, phone, direction: 'outbound', body: 'Who are Serving Foxes · brochure', sent_by: userId, media: { url: companyBrochure.url, mime_type: companyBrochure.contentType, filename: companyBrochure.filename } }).select('id').single();
  if (reservation.error) throw reservation.error;
  try {
    await assertContactOpen(db, leadId);
    const sent = await whatsappRequest('/messages', payload, await whatsappSender(db, { use: 'outbound_only' }));
    const id = sent.messages?.[0]?.id;
    if (!id) throw new Error('Brochure send outcome unknown. Check its status before retrying.');
    const saved = await db.from('whatsapp_messages').update({ provider_id: id, state: 'accepted' }).eq('id', reservation.data.id);
    if (saved.error) throw new Error('Brochure accepted but its status could not be saved. Check before retrying.');
    const reconciled = await db.rpc('whatsapp_reconcile', { _provider_id: id });
    if (reconciled.error) throw new Error('Brochure accepted; delivery status needs attention.');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Brochure send outcome unknown';
    const saved = await db.from('whatsapp_messages').update({ state: message.startsWith('WhatsApp [') ? 'failed' : 'unresolved', error: { message } }).eq('id', reservation.data.id);
    if (saved.error) throw new Error('Brochure status could not be saved. Check before retrying.');
    throw error;
  }
}