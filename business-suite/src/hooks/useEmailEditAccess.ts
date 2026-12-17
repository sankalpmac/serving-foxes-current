import {useQuery} from '@tanstack/react-query';
import {supabase} from '@/integrations/supabase/client';
import {useAuth} from '@/hooks/useAuth';
export function useEmailEditAccess(){const {user,isApproved}=useAuth();return useQuery({queryKey:['email-edit-access',user?.id],enabled:isApproved&&!!user,refetchInterval:30000,queryFn:async()=>{if(!user)return false;const r=await supabase.rpc('can_edit_emails',{_user_id:user.id});if(r.error)throw r.error;return r.data;}});}