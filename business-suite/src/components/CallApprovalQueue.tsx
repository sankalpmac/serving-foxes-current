import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Phone } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type ApprovalLead = { id: string; full_name: string; company: string | null; caller: string | null; calls: number };
export function CallApprovalQueue() {
  const { isAdmin } = useAuth();
  const [page,setPage]=useState(0);
  const cache=useQueryClient();
  const queue=useQuery({queryKey:['call-approval-queue',page],enabled:isAdmin,refetchInterval:30000,queryFn:async()=>{
    const r=await supabase.rpc('prospect_call_approval_queue',{p_page:page});if(r.error)throw r.error;
    return r.data as unknown as {rows:ApprovalLead[];total:number};
  }});
  const approve=useMutation({mutationFn:async(leadId:string)=>{
    const r=await supabase.rpc('approve_one_prospect_call',{p_lead:leadId,p_note:''});if(r.error)throw r.error;
  },onSuccess:()=>{void cache.invalidateQueries();toast.success('One additional call approved');},onError:e=>toast.error(e.message)});
  if(!isAdmin)return null;
  return <section className="space-y-4">
    <h2 className="flex items-center gap-2 text-base font-semibold"><Phone className="size-4"/>Call approvals</h2>
    {queue.isPending?<p className="text-sm text-muted-foreground">Loading prospects…</p>:queue.error?<p role="alert" className="text-sm text-destructive">{queue.error.message}</p>:!queue.data?.rows.length?<p className="text-sm text-muted-foreground">No prospects awaiting call approval.</p>:<div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Prospect</TableHead><TableHead>Caller</TableHead><TableHead>Calls recorded</TableHead><TableHead/></TableRow></TableHeader><TableBody>{queue.data.rows.map(l=><TableRow key={l.id}><TableCell>{l.full_name}<div className="text-xs text-muted-foreground">{l.company}</div></TableCell><TableCell>{l.caller??'Unassigned'}</TableCell><TableCell>{l.calls}</TableCell><TableCell><Button size="sm" variant="outline" disabled={approve.isPending} onClick={()=>approve.mutate(l.id)}>Approve one call</Button></TableCell></TableRow>)}</TableBody></Table></div>}
    {(queue.data?.total??0)>50?<div className="flex items-center justify-end gap-2"><Button variant="outline" size="icon" aria-label="Previous approval page" disabled={!page} onClick={()=>setPage(p=>p-1)}><ChevronLeft/></Button><span className="text-xs">{page*50+1}–{Math.min((page+1)*50,queue.data?.total??0)}</span><Button variant="outline" size="icon" aria-label="Next approval page" disabled={(page+1)*50>=(queue.data?.total??0)} onClick={()=>setPage(p=>p+1)}><ChevronRight/></Button></div>:null}
  </section>;
}