import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
export function EmailApprovalNavCount() {
  const {user,isApproved,isManager}=useAuth();
  const {data=0}=useQuery({queryKey:['email-approval-count',user?.id],enabled:isApproved&&isManager,refetchInterval:30000,queryFn:async()=>{
    const result=await supabase.from('email_send_approvals').select('id',{count:'exact',head:true}).eq('status','pending');
    if(result.error) throw result.error;
    return result.count ?? 0;
  }});
  return data>0?<span className="ml-auto rounded bg-destructive px-1.5 text-xs tabular-nums text-destructive-foreground" aria-label={`${data} pending email approvals`}>{data}</span>:null;
}
