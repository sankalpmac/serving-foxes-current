import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { getConfiguredWhatsAppTemplate } from '@/lib/whatsapp.functions';
export function useWhatsAppConfig(leadId?: string, enabled = true) {
  const fetch = useServerFn(getConfiguredWhatsAppTemplate);
  return useQuery({ queryKey: ['whatsapp-configured-template', leadId], enabled, queryFn: () => fetch({ data: leadId ? { leadId } : {} }), staleTime: 60000, refetchInterval: 60000, retry: false });
}