import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, CalendarClock } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '@/components/ui/table';
import { LeadTimelineSheet, type TimelineLead } from '@/components/LeadTimelineSheet';

export function MonthlyContactReview() {
  const { isAdmin } = useAuth();
  const [month, setMonth] = useState(new Date().toISOString().slice(0,7));
  const [page,setPage] = useState(0);
  const [timeline,setTimeline] = useState<TimelineLead | null>(null);
  const [review,setReview] = useState<string | null>(null);
  const [notes,setNotes] = useState('');
  const [renewed,setRenewed] = useState(false);
  const cache = useQueryClient();
  const rows = useQuery({queryKey:['monthly-contact-review',month,page],enabled:isAdmin,queryFn:async()=>{
    const end = new Date(`${month}-01T00:00:00Z`); end.setUTCMonth(end.getUTCMonth()+1);
    const r = await supabase.from('leads').select('*',{count:'exact'}).not('contact_stopped_at','is',null).lt('contact_review_at',end.toISOString()).order('contact_review_at').order('id').range(page*50,page*50+49);
    if(r.error)throw r.error; return {rows:r.data,count:r.count??0};
  }});
  const save=useMutation({mutationFn:async()=>{if(!review)return;const r=await supabase.rpc('contact_review_action',{p_lead:review,p_renewed:renewed,p_evidence:notes});if(r.error)throw r.error;},onSuccess:()=>{setReview(null);void cache.invalidateQueries();toast.success(renewed?'Renewed customer consent recorded — old sequences remain stopped':'Reviewed — contact stays stopped until next review');},onError:e=>toast.error(e.message)});
  if(!isAdmin)return null;
  return <section className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 text-base font-semibold"><CalendarClock className="size-4"/>Monthly contact review</h2><Input type="month" aria-label="Review month" className="w-44" value={month} onChange={e=>{if(e.target.value){setMonth(e.target.value);setPage(0);}}}/></div>
    <p className="text-sm text-muted-foreground">Opted-out prospects and overdue reviews. All contact stays stopped; monthly review never sends a message. Record renewed customer consent before any marketing contact.</p>
    {rows.error?<p role="alert" className="text-destructive">{rows.error.message}</p>:null}
    <div className="overflow-x-auto"><Table><TableHeader><TableRow>{['Prospect','Opt-out','Review due','Contact'].map(v=><TableHead key={v}>{v}</TableHead>)}</TableRow></TableHeader><TableBody>{rows.data?.rows.map(l=><TableRow key={l.id}><TableCell><Button variant="link" className="h-auto p-0" onClick={()=>setTimeline(l)}>{l.full_name}</Button><div className="text-xs text-muted-foreground">{l.company}</div></TableCell><TableCell className="max-w-80 whitespace-normal"><div>{l.contact_stop_channel} · {l.contact_stopped_at?new Date(l.contact_stopped_at).toLocaleDateString():''}</div><div className="text-xs text-muted-foreground">{l.contact_stop_reason}</div></TableCell><TableCell>{l.contact_review_at?new Date(l.contact_review_at).toLocaleDateString():'—'}</TableCell><TableCell><Button variant="outline" size="sm" onClick={()=>{setReview(l.id);setNotes('');setRenewed(false);}}>Review</Button></TableCell></TableRow>)}</TableBody></Table></div>
    {!rows.isPending&&!rows.data?.count?<p className="text-sm text-muted-foreground">No prospects waiting for review this month.</p>:null}
    <div className="flex items-center justify-between"><span className="text-xs text-muted-foreground">{rows.data?.count??0} prospects</span><div className="flex gap-2"><Button variant="outline" size="icon" aria-label="Previous reviews" disabled={!page} onClick={()=>setPage(p=>p-1)}><ChevronLeft/></Button><Button variant="outline" size="icon" aria-label="Next reviews" disabled={(page+1)*50>=(rows.data?.count??0)} onClick={()=>setPage(p=>p+1)}><ChevronRight/></Button></div></div>
    <Dialog open={Boolean(review)} onOpenChange={v=>{if(!v)setReview(null);}}><DialogContent><DialogHeader><DialogTitle>Review contact preferences</DialogTitle></DialogHeader><Label htmlFor="review-notes">Review notes / customer consent evidence</Label><Textarea id="review-notes" value={notes} onChange={e=>setNotes(e.target.value)} maxLength={2000}/><label className="flex items-start gap-2 text-sm"><Checkbox checked={renewed} onCheckedChange={v=>setRenewed(v===true)}/>The customer explicitly renewed consent for contact. I have recorded when, how and what they agreed to.</label><DialogFooter><Button disabled={notes.trim().length<10||save.isPending} onClick={()=>save.mutate()}>{renewed?'Record renewed consent':'Keep stopped · review next month'}</Button></DialogFooter></DialogContent></Dialog>
    <LeadTimelineSheet lead={timeline} onClose={()=>setTimeline(null)}/>
  </section>;
}