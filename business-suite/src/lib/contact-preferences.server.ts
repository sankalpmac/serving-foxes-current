import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

export async function assertContactOpen(db: SupabaseClient<Database>, leadId: string) {
  const result = await db.rpc('lead_contact_open', { p_lead: leadId });
  if (result.error) throw new Error('Could not check contact preferences. Nothing sent.');
  if (!result.data) throw new Error('Contact stopped at the customer’s request.');
}

export async function assertEmailFollowUpOpen(db: SupabaseClient<Database>, leadId: string) {
  const result=await db.rpc('lead_email_follow_up_open',{p_lead:leadId});
  if(result.error)throw new Error('Could not check email reply status. Nothing sent.');
  if(!result.data)throw new Error('Email follow-ups are stopped after a reply or delivery failure.');
}