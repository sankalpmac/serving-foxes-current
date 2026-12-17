import { useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery,useQueryClient } from '@tanstack/react-query';
import { Check, X, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/useAuth';
import { listEmailApprovals,approveEmail,rejectEmail } from '@/lib/email-approval.functions';

export const Route=createFileRoute('/_authenticated/approvals')({
  head:()=>({meta:[{title:'Email approvals — Serving Foxes'},{name:'description',content:'Review edited lead emails and approval history in Serving Foxes.'},{property:'og:title',content:'Email approvals — Serving Foxes'},{property:'og:description',content:'Review pending email requests from your team.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),
  component:EmailApprovalsPage,
});
function EmailApprovalsPage() {
  const {isManager,isApproved,user}=useAuth();
  const list=useServerFn(listEmailApprovals);
  const queue=useQuery({queryKey:['email-approvals',user?.id],enabled:isApproved&&isManager,queryFn:()=>list(),refetchInterval:30000});
  return <AppShell title="Email approvals">{!isManager?<p className="text-muted-foreground">Only admins and Team Leaders can review emails.</p>:queue.isPending?<Loader2 className="size-5 animate-spin"/>:queue.isError?<div className="space-y-2"><p className="text-destructive">{queue.error.message}</p><Button variant="outline" onClick={()=>void queue.refetch()}>Try again</Button></div>:<div className="space-y-8">
    <section className="space-y-4"><h2 className="text-lg font-semibold">Pending ({queue.data.filter(r=>r.status==='pending').length})</h2>{queue.data.filter(r=>r.status==='pending').map(r=><ApprovalRequest key={r.id} request={r}/>)}{!queue.data.some(r=>r.status==='pending')?<p className="text-muted-foreground">No emails awaiting approval.</p>:null}</section>
    <section className="space-y-4"><h2 className="text-lg font-semibold">Recent history</h2>{queue.data.filter(r=>r.status!=='pending').map(r=><details key={r.id} className="border-b border-border py-3"><summary className="cursor-pointer break-words text-sm"><span className="font-medium">{r.lead?.full_name ?? 'Lead'} · {r.subject}</span><span className="ml-2 text-muted-foreground">{r.status==='approved'&&!r.sent_at?'Sending':r.status} · {r.requested_by_name}</span></summary><div className="mt-3 space-y-2 text-sm"><p>{r.reviewed_by_name ? `Reviewed by ${r.reviewed_by_name}` : ''} · {new Date(r.created_at).toLocaleString()}</p>{r.review_note?<p>{r.review_note}</p>:null}{r.error?<p className="text-destructive">{r.error}</p>:null}<p className="whitespace-pre-wrap break-words">{r.body}</p></div></details>)}{!queue.data.some(r=>r.status!=='pending')?<p className="text-muted-foreground">No review history yet.</p>:null}</section>
  </div>}</AppShell>;
}
type Request=Awaited<ReturnType<typeof listEmailApprovals>>[number];
function ApprovalRequest({request:r}:{request:Request}) {
  const approve=useServerFn(approveEmail),reject=useServerFn(rejectEmail);
  const client=useQueryClient();
  const [busy,setBusy]=useState(false),[rejecting,setRejecting]=useState(false),[note,setNote]=useState('');
  const [subject,setSubject]=useState(r.subject),[body,setBody]=useState(r.body);
  const review=async(action:'approve'|'reject')=>{
    if(busy) return;
    setBusy(true);
    try {
      if(action==='approve') await approve({data:{id:r.id,subject,body}}); else await reject({data:{id:r.id,note}});
      toast.success(action==='approve'?'Email approved and sent':'Email rejected');
    } catch(error) {toast.error(error instanceof Error?error.message:'Could not review this email.');}
    finally {setBusy(false);for(const key of ['email-approvals','email-approval-count','app-notifications','lead-email-approvals','lead-sent-templates','leads','my-leads','lead-timeline']) void client.invalidateQueries({queryKey:[key]});}
  };
  return <article className="space-y-4 rounded-md border border-border bg-card p-4">
    <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h3 className="break-words font-semibold">{r.lead?.full_name ?? 'Lead'}{r.lead?.company ? ` · ${r.lead.company}` : ''}</h3><p className="break-words text-sm text-muted-foreground">{r.lead?.email} · {r.requested_by_name ?? 'Team member'} · {r.kind}</p></div><p className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString()}</p></div>
    <p className="text-sm text-muted-foreground">{r.template_name ?? 'Custom email'} · {r.mode}{r.attach_brochure?' · Brochure attached':''}</p>
    <div className="grid min-w-0 gap-5 lg:grid-cols-2"><div className="min-w-0 space-y-2"><h4 className="text-sm font-semibold">Email to send</h4><Label htmlFor={`approval-subject-${r.id}`}>Subject</Label><Input id={`approval-subject-${r.id}`} value={subject} disabled={busy} onChange={event=>setSubject(event.target.value)} /><Label htmlFor={`approval-body-${r.id}`}>Message</Label><Textarea id={`approval-body-${r.id}`} rows={12} value={body} disabled={busy} onChange={event=>setBody(event.target.value)} /></div><div className="min-w-0 space-y-2 border-t border-border pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0"><h4 className="text-sm font-semibold">Original saved template</h4>{r.original?<><p className="break-words font-medium">{r.original.subject}</p><p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{r.original.body}</p></>:<p className="text-sm text-muted-foreground">{r.template_id?'Original template no longer available.':'Custom email — no original template.'}</p>}</div></div>
    <div className="flex flex-wrap gap-2"><Button onClick={()=>void review('approve')} disabled={busy}><Check className="size-4"/>{busy?'Processing…':'Approve & send'}</Button><Button variant="outline" disabled={busy} onClick={()=>setRejecting(!rejecting)}><X className="size-4"/>Reject</Button></div>
    {rejecting?<div className="space-y-2"><Label htmlFor={`reject-${r.id}`}>Rejection note (optional)</Label><Textarea id={`reject-${r.id}`} value={note} disabled={busy} onChange={e=>setNote(e.target.value)} /><Button variant="destructive" disabled={busy} onClick={()=>void review('reject')}>Reject email</Button></div>:null}
  </article>;
}
