import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarHeart, ChevronLeft, ChevronRight, Check } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { COMPANY_REACTIONS, canReadCompanyReaction, reactionDayAllowed } from '@/lib/company-reactions';
import { cn } from '@/lib/utils';

const dateKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

export function CompanyReactionCalendar({ member }: { member: string }) {
  const { user, isAdmin } = useAuth();
  const [month, setMonth] = useState(() => new Date());
  const [chosen, setChosen] = useState<string | null>(null);
  const [posted, setPosted] = useState<Record<string,string>>({});
  const cache = useQueryClient();
  const own = Boolean(user && canReadCompanyReaction(user.id, member));
  const memberProfile = useQuery({ queryKey: ['reaction-member-name', member], enabled: own || isAdmin, queryFn: async () => {
    const r = await supabase.from('profiles').select('full_name').eq('id', member).maybeSingle();
    if (r.error) throw r.error;
    return r.data;
  }});
  const memberName = memberProfile.data?.full_name?.trim() || (own ? 'you' : 'team member');
  const start = dateKey(new Date(month.getFullYear(),month.getMonth(),1));
  const end = dateKey(new Date(month.getFullYear(),month.getMonth()+1,1));
  const today = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const query = useQuery({queryKey:['company-reactions',user?.id,member,start],enabled:own,refetchInterval:30_000,queryFn:async()=>{
    const r = await supabase.from('company_reactions').select('day,emoji').eq('user_id',member).gte('day',start).lt('day',end).order('day');
    if(r.error)throw r.error;
    return r.data;
  }});
  const save = useMutation({mutationFn:async(emoji:string)=>{
    if(!isAdmin || !chosen)throw new Error('Reaction unavailable');
    const r=await supabase.rpc('set_company_reaction',{p_user:member,p_day:chosen,p_emoji:emoji});
    if(r.error)throw r.error;
    return {day:chosen,emoji};
  },onSuccess:r=>{setPosted(p=>({...p,[r.day]:r.emoji}));setChosen(null);void cache.invalidateQueries({queryKey:['company-reactions']});toast.success('Daily reaction added');},onError:e=>toast.error(e.message)});
  if(!own && !isAdmin)return null;
  const days = new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
  const offset = (new Date(month.getFullYear(),month.getMonth(),1).getDay()+6)%7;
  const label = month.toLocaleDateString('en-GB',{month:'long',year:'numeric'});
  return <section className="dashboard-chart space-y-4 border-y border-border py-5" data-tone="pink" aria-label="Company reaction calendar">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="flex min-w-0 items-center gap-2 text-base font-semibold"><CalendarHeart className="size-5 shrink-0 text-chart-5"/><span className="break-words">Serving Foxes’ reaction · {memberName}</span></h2><div className="flex items-center gap-1"><Button variant="ghost" size="icon" aria-label="Previous reaction month" onClick={()=>setMonth(m=>new Date(m.getFullYear(),m.getMonth()-1,1))}><ChevronLeft/></Button><span className="w-36 text-center text-sm font-medium">{label}</span><Button variant="ghost" size="icon" aria-label="Next reaction month" onClick={()=>setMonth(m=>new Date(m.getFullYear(),m.getMonth()+1,1))}><ChevronRight/></Button></div></div>
    {query.error?<p role="alert" className="text-sm text-destructive">Couldn't load your reactions.<Button variant="ghost" onClick={()=>void query.refetch()}>Retry</Button></p>:null}
    <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
      {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=><span key={d} className="text-center text-xs text-muted-foreground">{d}</span>)}
      {Array.from({length:offset},(_,i)=><div key={`blank-${i}`}/>)}
      {Array.from({length:days},(_,i)=>{
        const day=dateKey(new Date(month.getFullYear(),month.getMonth(),i+1));
        const emoji=own?query.data?.find(r=>r.day===day)?.emoji:undefined;
        const content=<><span className={cn('text-xs',day===today&&'font-semibold text-primary')}>{i+1}</span><span className="flex h-8 items-center justify-center text-2xl" aria-hidden="true">{emoji??(posted[day]?<Check className="size-4 text-success"/>:'·')}</span></>;
        const cls=cn('flex h-20 min-w-0 flex-col items-center justify-center gap-1 rounded-md border px-1',emoji?'border-chart-5/25 bg-chart-5/10':'border-border bg-card',day===today&&'border-primary');
        return isAdmin?<Button key={day} variant="ghost" disabled={!reactionDayAllowed(day,today)} aria-label={`Set company reaction for ${day}`} onClick={()=>setChosen(day)} className={cls}>{content}</Button>:<div key={day} className={cls} aria-label={`${day}: ${emoji??'No reaction yet'}`} title={emoji?COMPANY_REACTIONS.find(r=>r.emoji===emoji)?.label:undefined}>{content}</div>;
      })}
    </div>
    <Dialog open={Boolean(chosen)} onOpenChange={v=>{if(!v)setChosen(null);}}><DialogContent className="sm:max-w-sm"><DialogHeader><DialogTitle>Daily reaction · {chosen}</DialogTitle></DialogHeader><div className="grid grid-cols-3 gap-3">{COMPANY_REACTIONS.map(r=><Button key={r.emoji} variant="outline" className="h-16 text-3xl" title={r.label} aria-label={`Send ${r.label} reaction`} disabled={save.isPending} onClick={()=>save.mutate(r.emoji)}>{r.emoji}</Button>)}</div></DialogContent></Dialog>
  </section>;
}