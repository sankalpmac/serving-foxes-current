import { useState } from 'react';
import { DateTime } from 'luxon';
import { useQuery } from '@tanstack/react-query';
import { Trophy } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { AchievementDay } from '@/lib/weekly-achievements';
import { Input } from './ui/input';

export function WeeklyAchievements({ member }: { member: string }) {
  const [day, setDay] = useState(() => DateTime.now().setZone('Europe/London').toISODate() ?? '');
  const results = useQuery({
    queryKey: ['weekly-achievements', member, day, day],
    enabled: Boolean(day), refetchInterval: 30000,
    queryFn: async () => {
      const result = await supabase.rpc('weekly_achievements', { p_user: member, p_from: day, p_to: day });
      if (result.error) throw result.error;
      return result.data as unknown as AchievementDay[];
    },
  });
  const full = results.data?.[0]?.confirmed_full ?? false;
  const progress = Math.max(0,Math.min(1,results.data?.[0]?.confirmed_progress ?? 0));
  return <section className="space-y-3 border-y border-border py-4" aria-label="Achievements">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">Achievements</h2>
      <Input type="date" aria-label="Achievements date" value={day} onChange={event => setDay(event.target.value)} className="w-44" />
    </div>
    {results.error ? <p role="alert" className="text-sm text-destructive">{results.error.message}</p> : null}
    <div className="achievement-band bg-primary p-5 text-primary-foreground">
      <p className="flex items-center gap-2 text-sm font-medium"><Trophy className="size-4" />Confirmed</p>
      {results.isPending ? <p className="mt-3 text-sm">Loading achievements…</p> : results.error ? null : <>
        <div className="achievement-track mt-4 h-3 w-full overflow-hidden rounded-full" role="progressbar" aria-label="Confirmed achievement" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress*100)} aria-valuetext={full?'Target reached':'In progress'}>
          <div className="achievement-fill h-full rounded-full transition-all motion-reduce:transition-none" style={{width:`${progress*100}%`}} />
        </div>
        <p className="mt-3 text-sm text-primary-foreground/90">{full ? 'Target reached — great work!' : 'Keep going — your next confirmation counts.'}</p>
      </>}
    </div>
  </section>;
}
