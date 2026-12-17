import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Phone, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { LeadEmailButtons } from '@/components/LeadEmailButtons';
import { LeadWhatsAppButton } from '@/components/LeadWhatsAppButton';
import { startCall, getAgentStatus } from '@/lib/voiso.functions';
export function CompanyContactActions({leadId}:{leadId:string}) {
 const {user,isManager}=useAuth();const [busy,setBusy]=useState(false);const call=useServerFn(startCall);const statusFn=useServerFn(getAgentStatus);
 const lead=useQuery({queryKey:['company-action-lead',leadId],queryFn:async()=>{const r=await supabase.from('leads').select('*').eq('id',leadId).maybeSingle();if(r.error)throw r.error;return r.data;},refetchInterval:10000});
 const status=useQuery({queryKey:['company-call-status'],queryFn:()=>statusFn(),staleTime:60000});
 const mine=lead.data?.assigned_to===user?.id;
 if(!lead.data||(!mine&&!isManager))return <Button size="sm" variant="outline" disabled={busy} onClick={async()=>{setBusy(true);try{const r=await supabase.rpc('claim_company_lead',{p_lead:leadId});if(r.error)throw r.error;await lead.refetch();}catch(e){toast.error(e instanceof Error?e.message:'Could not select prospect');}finally{setBusy(false);}}}><UserPlus/>Work this prospect</Button>;
 return <div className="flex flex-wrap gap-1"><Button size="sm" variant="outline" disabled={busy||!lead.data.phone} onClick={async()=>{if(status.data?.panelUrl)window.open(status.data.panelUrl,'servingfoxes-voiso');setBusy(true);try{await call({data:{leadId}});toast.success('Calling — answer in Voiso');}catch(e){toast.error(e instanceof Error?e.message:'Could not call');}finally{setBusy(false);}}}><Phone/>Call</Button><LeadEmailButtons lead={{...lead.data,outreach_scope:'new_companies'}}/><LeadWhatsAppButton lead={lead.data}/></div>;
}