import { supabase } from '@/integrations/supabase/client';

export const SUPPORT_STATUSES = [
  { value: 'pending', label: 'Pending' },
  { value: 'terminal_delivered', label: 'Terminal delivered' },
  { value: 'onboarding_lapsed', label: 'Not onboarded' },
  { value: 'not_interested', label: 'Not interested' },
  { value: 'customer', label: 'Live' },
] as const;

export const SOURCE_LABEL: Record<string, string> = { whatsapp: 'WhatsApp', email: 'Email', meta_lead: 'Meta lead', manual: 'Manual' };

export type SupportService = { id: string; name: string; active: boolean; enabled: boolean };
export type SupportContact = {
  id: string; source: string; name: string | null; phone: string | null; email: string | null;
  status: string; unread: boolean; last_message_at: string | null; last_message_preview: string | null;
  email_assigned_to: string | null; whatsapp_number_id: string | null; receive_everything: boolean;
  services: SupportService[]; note_count: number; created_at: string;
};
export type SupportMessage = { id: string; channel: 'whatsapp' | 'email' | 'sms' | 'call'; direction: string; body: string | null; subject: string | null; at: string; state: string | null; failure_reason: unknown };
export type SupportTemplate = { template_id: string; name: string; language: string; components: { type: string; text?: string }[] };

/** Admin and Team Leaders (senior consultants) may open Customer Support in the Suite. */
export function canUseSupport(role: string): boolean { return role === 'admin' || role === 'senior_consultant'; }

/** Support contacts and their conversations stay Admin only. */
export function canUseSupportContacts(role: string): boolean { return role === 'admin'; }

/** Email is allowed only to the Admin-assigned person. */
export function canEmailContact(contact: Pick<SupportContact, 'email' | 'email_assigned_to'>, userId: string | undefined): boolean {
  return !!contact.email && !!userId && contact.email_assigned_to === userId;
}

export async function callSupportSend(payload: Record<string, unknown>) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Please sign in again.');
  const res = await fetch('/api/public/support-send', {
    method: 'POST', credentials: 'omit',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; templates?: SupportTemplate[]; message_id?: string };
  if (!res.ok || !json.ok) throw new Error(json.error || (res.status === 429 ? 'Too many messages this minute. Please wait.' : 'Could not complete the request.'));
  return json;
}
