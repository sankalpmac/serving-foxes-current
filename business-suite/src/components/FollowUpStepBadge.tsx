import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
export function useFollowUpStepLabels(ids:string[]){
 return useQuery({queryKey:['follow-up','labels',ids],enabled:ids.length>0,queryFn:async()=>{const r=await supabase.rpc('follow_up_step_labels',{p_ids:ids});if(r.error)throw r.error;return r.data as Record<string,number>;}});
}
export function FollowUpStepBadge({step}:{step:number|undefined}){return step?<Badge variant="outline">Step {step} of 13</Badge>:null;}