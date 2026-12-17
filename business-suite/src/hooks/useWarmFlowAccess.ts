import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';

export function useWarmFlowAccess() {
  const { user, isApproved } = useAuth();
  return useQuery({
    queryKey: ['warm-flow-access', user?.id],
    enabled: isApproved && !!user,
    staleTime: 0,
    refetchInterval: 15000,
    queryFn: async () => {
      const result = await supabase.rpc('can_view_warm_flow');
      if (result.error) throw result.error;
      return result.data === true;
    },
  });
}