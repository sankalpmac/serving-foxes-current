import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';

export function useInterestedLeadsAccess() {
  const { user, isApproved } = useAuth();
  return useQuery({
    queryKey: ['interested-leads-access', user?.id],
    enabled: isApproved && !!user,
    staleTime: 0,
    refetchInterval: 15000,
    queryFn: async () => {
      const result = await supabase.rpc('can_view_interested_leads');
      if (result.error) throw result.error;
      return result.data === true;
    },
  });
}