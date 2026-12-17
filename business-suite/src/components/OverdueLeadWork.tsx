import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { DateTime } from 'luxon';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/integrations/supabase/client';
import { EnrolFollowUps } from './FollowUpHub';
export function OverdueLeadWork({onLogCall}:{onLogCall:((id:string)=>void)|undefined}){
 const [page,setPage]=useState(0);
 const {data=[]}=useQuery({queryKey:['follow-up','legacy-overdue-work',page],queryFn:async()=>{const r=await supabase.from('leads').select('id,full_name,company,follow_up_at,follow_up_attempts').lt('follow_up_at',new Date().toISOString()).not('last_called_at','is',null).is('contact_stopped_at',null).order('follow_up_at').order('id').range(page*25,page*25+24);if(r.error)throw r.error;return r.data;}});
 return <section className="space-y-2"><h3 className="font-semibold">Existing overdue follow-ups</h3>{data.map(l=><div key={l.id} className="flex flex-wrap items-center gap-3 border-b py-3"><div className="mr-auto"><strong>{l.full_name}</strong><p className="text-sm text-muted-foreground">{l.company} · {l.follow_up_at?DateTime.fromISO(l.follow_up_at).setZone('Europe/London').toFormat('d LLL HH:mm'):''}</p></div><Badge variant="destructive">Overdue</Badge><EnrolFollowUps ids={[l.id]}/>{onLogCall&&<Button size="sm" variant="outline" onClick={()=>onLogCall(l.id)}>Log call</Button>}</div>)}<div className="flex justify-end gap-2"><Button size="sm" variant="outline" disabled={!page} onClick={()=>setPage(page-1)}>Previous overdue leads</Button><Button size="sm" variant="outline" disabled={data.length<25} onClick={()=>setPage(page+1)}>Next overdue leads</Button></div></section>;
}