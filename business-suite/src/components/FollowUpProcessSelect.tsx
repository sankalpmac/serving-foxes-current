import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/integrations/supabase/client';
import { PRODUCTS, PRODUCT_LABEL, type Process } from '@/lib/follow-up-engine';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { selectedMemberProcesses } from '@/lib/member-processes';
export function FollowUpProcessSelect({leadId}:{leadId:string}){
 const {user,isAdmin,isApproved}=useAuth();
 const processes=useQuery({queryKey:['member-processes',user?.id],enabled:isApproved&&!isAdmin&&!!user,refetchInterval:30000,queryFn:async()=>{if(!user)return [];const r=await supabase.from('member_processes').select('*').eq('member_id',user.id);if(r.error)throw r.error;return r.data;}});
 const qc=useQueryClient();const {data}=useQuery({queryKey:['follow-up','process',leadId],queryFn:async()=>{const r=await supabase.from('leads').select('process,follow_up_direction').eq('id',leadId).single();if(r.error)throw r.error;return r.data;}});
 const allowed=isAdmin?PRODUCTS:selectedMemberProcesses(processes.data??[],user?.id??'',data?.follow_up_direction??'outbound');
 return <div className="flex min-w-0 flex-wrap items-center gap-2"><Select value={data?.process??'none'} onValueChange={async v=>{if(v==='none')return;const r=await supabase.rpc('follow_up_set_process',{p_lead:leadId,p_process:v as Process});if(r.error){toast.error(r.error.message);return;}void qc.invalidateQueries({queryKey:['follow-up']});void qc.invalidateQueries({queryKey:['performance-schedule-prospects']});}}><SelectTrigger className="w-full sm:w-64" aria-label="Process" disabled={!allowed.length}><SelectValue placeholder="Not assigned"/></SelectTrigger><SelectContent><SelectItem value="none" disabled>Not assigned</SelectItem>{allowed.map(p=><SelectItem key={p} value={p}>{PRODUCT_LABEL[p]}</SelectItem>)}</SelectContent></Select><Badge variant={data?.follow_up_direction==='inbound'?'default':'outline'}>{data?.follow_up_direction==='inbound'?'Inbound':'Outbound'}</Badge></div>;
}