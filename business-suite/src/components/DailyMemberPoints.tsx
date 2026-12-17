import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, Save, Check } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { DEFAULT_DAILY_POINTS, canEditDailyPoints, canReadDailyPoints, validDailyNotes } from '@/lib/daily-points';
import { londonReactionDay, COMPANY_REACTIONS, canReadCompanyReaction } from '@/lib/company-reactions';
import { COMPANY_HOLIDAYS, companyHoliday } from '@/lib/company-holidays';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const dateKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

export function DailyMemberPoints({ member, hideHeading = false }: { member: string; hideHeading?: boolean }) {
  const { user, role, isAdmin } = useAuth();
  const cache = useQueryClient();
  const [today, setToday] = useState(() => londonReactionDay(new Date()));
  const [month, setMonth] = useState(() => new Date());
  const [chosen, setChosen] = useState<string | null>(null);
  const [draft, setDraft] = useState({ ...DEFAULT_DAILY_POINTS });
  const [posted, setPosted] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const timer = window.setInterval(() => setToday(londonReactionDay(new Date())), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const allowed = Boolean(user && canReadDailyPoints(role, user.id, member));
  const editable = canEditDailyPoints(role);
  const start = dateKey(new Date(month.getFullYear(), month.getMonth(), 1));
  const end = dateKey(new Date(month.getFullYear(), month.getMonth()+1, 1));
  const own = Boolean(user && canReadCompanyReaction(user.id, member));
  const profile = useQuery({ queryKey: ['reaction-member-name', member], enabled: allowed, queryFn: async () => {
    const r = await supabase.from('profiles').select('full_name').eq('id',member).maybeSingle();
    if(r.error) throw r.error;
    return r.data;
  }});
  const reactions = useQuery({ queryKey: ['company-reactions',user?.id,member,start], enabled: own, refetchInterval: 30_000, queryFn: async () => {
    const r = await supabase.from('company_reactions').select('day,emoji').eq('user_id',member).gte('day',start).lt('day',end);
    if(r.error) throw r.error;
    return r.data;
  }});
  const postReaction = useMutation({ mutationFn: async (emoji: string) => {
    if (!isAdmin || !chosen || chosen>today) throw new Error('Reaction unavailable');
    const r = await supabase.rpc('set_company_reaction',{p_user:member,p_day:chosen,p_emoji:emoji});
    if(r.error) throw r.error;
    return chosen;
  }, onSuccess: day => { setPosted(p=>({...p,[day]:true})); void cache.invalidateQueries({queryKey:['company-reactions']}); toast.success('Reaction added'); }, onError: e=>toast.error(e.message) });
  const query = useQuery({ queryKey: ['daily-member-points', user?.id, member, start], enabled: allowed, refetchInterval: 30_000, queryFn: async () => {
    const r = await supabase.from('daily_member_points').select('day,unicorn_points,popcorn_points,unicorn_notes,popcorn_notes').eq('user_id', member).gte('day', start).lt('day', end).order('day');
    if (r.error) throw r.error;
    return r.data;
  }});
  const save = useMutation({ mutationFn: async () => {
    if (!user || !editable || !chosen || chosen>today) throw new Error('Points are read-only');
    if (!validDailyNotes(draft.unicorn_notes) || !validDailyNotes(draft.popcorn_notes)) throw new Error('Add up to three short notes per side');
    const r = await supabase.from('daily_member_points').upsert({ user_id: member, day: chosen, ...draft, updated_by: user.id });
    if (r.error) throw r.error;
  }, onSuccess: () => { void cache.invalidateQueries({ queryKey: ['daily-member-points'] }); setChosen(null); toast.success('Points and notes saved'); }, onError: e => toast.error(e.message) });
  const openDay = (day: string) => {
    const row = query.data?.find(r => r.day === day) ?? DEFAULT_DAILY_POINTS;
    setDraft({ unicorn_points: row.unicorn_points, popcorn_points: row.popcorn_points, unicorn_notes: [...row.unicorn_notes], popcorn_notes: [...row.popcorn_notes] });
    setChosen(day);
  };
  if (!allowed) return null;
  const days = new Date(month.getFullYear(), month.getMonth()+1, 0).getDate();
  const offset = (new Date(month.getFullYear(), month.getMonth(), 1).getDay()+6)%7;
  return <section aria-label="Daily emoji points" className="space-y-4 border-y border-border py-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      {hideHeading ? <span /> : <h2 className="flex min-w-0 items-center gap-2 text-base font-semibold"><CalendarDays className="size-5 shrink-0 text-chart-5"/><span className="break-words">Serving Foxes’ reaction · {profile.data?.full_name?.trim() || (own?'you':'team member')}</span></h2>}
      <div className="flex items-center gap-1"><Button variant="ghost" size="icon" aria-label="Previous points month" onClick={() => setMonth(m => new Date(m.getFullYear(),m.getMonth()-1,1))}><ChevronLeft/></Button><span className="w-36 text-center text-sm font-medium">{month.toLocaleDateString('en-GB',{month:'long',year:'numeric'})}</span><Button variant="ghost" size="icon" aria-label="Next points month" onClick={() => setMonth(m => new Date(m.getFullYear(),m.getMonth()+1,1))}><ChevronRight/></Button></div>
    </div>
    {reactions.error?<p role="alert" className="text-sm text-destructive">Couldn’t load your reactions.<Button variant="ghost" onClick={()=>void reactions.refetch()}>Retry</Button></p>:null}
    {query.error ? <p role="alert" className="text-sm text-destructive">Couldn’t load your points.<Button variant="ghost" onClick={() => void query.refetch()}>Retry</Button></p> : <div className="grid grid-cols-7 gap-1 sm:gap-2">
      {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d => <span key={d} className="text-center text-xs text-muted-foreground">{d}</span>)}
      {Array.from({length:offset},(_,i) => <div key={`blank-${i}`}/>)}
      {Array.from({length:days},(_,i) => {
        const day = dateKey(new Date(month.getFullYear(), month.getMonth(), i+1));
        const emoji = own ? reactions.data?.find(r=>r.day===day)?.emoji : undefined;
        const holiday = companyHoliday(day);
        return <Button key={day} variant="ghost" aria-label={`Open points for ${day}${holiday?`: ${holiday.name}`:''}`} title={holiday?.name} disabled={query.isLoading || Boolean(query.error)} onClick={() => openDay(day)} className={cn('relative flex h-20 min-w-0 flex-col gap-1 rounded-md border px-0.5 text-xs',emoji?'border-chart-5/30 bg-chart-5/10':'border-border bg-card',holiday?.observed&&'border-success bg-success/15',holiday&&!holiday.observed&&'border-dashed border-success',day===today&&'border-primary')}>
          <span className={cn(day===today&&'font-semibold text-primary')}>{i+1}</span>
          <span className="flex h-8 items-center justify-center text-2xl" aria-hidden="true">{emoji ?? (posted[day]?<Check className="size-4 text-success"/>:<span className="whitespace-nowrap text-base">🦄 🍿</span>)}</span>
        </Button>;
      })}
    </div>}
    <ul className="space-y-1 text-xs text-muted-foreground">{COMPANY_HOLIDAYS.filter(h=>h.day>=start&&h.day<end).map(h=><li key={h.day}><span className={cn('mr-2 inline-block size-2 border border-success',h.observed?'bg-success':'border-dashed')} aria-hidden="true"/>{Number(h.day.slice(-2))} · {h.name}{h.observed?' · Bank holiday':''}</li>)}</ul>
    <Dialog open={Boolean(chosen)} onOpenChange={v => { if (!v && !save.isPending) setChosen(null); }}><DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Points & notes · {chosen}</DialogTitle></DialogHeader><form className="space-y-4" onSubmit={e => { e.preventDefault(); save.mutate(); }}>
      {chosen&&companyHoliday(chosen)?<p className="border-l-4 border-success bg-success/10 px-3 py-2 text-sm font-medium">{companyHoliday(chosen)?.name}</p>:null}
      {isAdmin&&chosen&&chosen<=today?<div className="space-y-2"><h3 className="text-sm font-semibold">Daily reaction</h3><div className="flex flex-wrap gap-2">{COMPANY_REACTIONS.map(r=><Button key={r.emoji} type="button" variant="outline" title={r.label} aria-label={`Send ${r.label} reaction`} disabled={postReaction.isPending} onClick={()=>postReaction.mutate(r.emoji)} className="size-11 text-2xl">{r.emoji}</Button>)}</div></div>:null}
      <div className="grid gap-5 sm:grid-cols-2">{([{score:'unicorn_points',notes:'unicorn_notes',label:'🦄 Unicorn'}, {score:'popcorn_points',notes:'popcorn_notes',label:'🍿 Popcorn'}] as const).map(side => <div key={side.score} className="min-w-0 space-y-3">
        <h3 className="text-base font-semibold">{side.label}</h3>
        <div className="space-y-1"><Label htmlFor={side.score}>Points</Label><Input id={side.score} aria-label={`${side.label} points`} type="number" min={0} step={1} required readOnly={!editable || Boolean(chosen&&chosen>today)} value={draft[side.score]} onChange={e => setDraft(d => ({...d,[side.score]:Number(e.target.value)}))}/></div>
        {draft[side.notes].map((note,index) => <div key={index} className="space-y-1"><Label htmlFor={`${side.notes}-${index}`}>Note {index+1}</Label><Textarea id={`${side.notes}-${index}`} aria-label={`${side.label} note ${index+1}`} rows={2} maxLength={280} readOnly={!editable || Boolean(chosen&&chosen>today)} value={note} onChange={e => setDraft(d => ({...d,[side.notes]:d[side.notes].map((n,i) => i===index?e.target.value:n)}))}/></div>)}
      </div>)}</div>
      {editable&&chosen&&chosen<=today?<Button type="submit" disabled={save.isPending}><Save className="size-4"/>Save notes</Button>:null}
    </form></DialogContent></Dialog>
  </section>;
}
