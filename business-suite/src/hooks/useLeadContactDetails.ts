import { useQuery } from '@tanstack/react-query';
import type { Database } from '@/integrations/supabase/types';

export type SavedLeadContactDetails = Pick<Database['public']['Tables']['leads']['Row'], 'full_name' | 'phone' | 'email' | 'extra_emails' | 'additional_contacts'>;

/** Observe the editor's canonical record without adding per-row network reads. */
export function useLeadContactDetails<T extends { id: string; full_name: string }>(lead: T) {
  const { data } = useQuery<SavedLeadContactDetails>({
    queryKey: ['lead-contacts', lead.id],
    enabled: false,
    queryFn: () => { throw new Error('Contact details are loaded by the contact editor.'); },
  });
  return data ? { ...lead, full_name: data.full_name, phone: data.phone, email: data.email, additional_contacts: data.additional_contacts, extra_emails: data.extra_emails } : lead;
}