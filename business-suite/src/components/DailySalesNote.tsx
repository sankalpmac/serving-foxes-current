import { useEffect, useState } from 'react';
import { Sparkles, Quote } from 'lucide-react';
import { dailySalesNote } from '@/lib/company-reactions';
import sparkPicture from '@/assets/thought-of-the-day.png';

export function DailySalesNote({compact=false}:{compact?:boolean}) {
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    const refresh = () => setNote(dailySalesNote(new Date()));
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);
  if(compact)return <aside aria-label="Thought of the day" className="space-y-3 border-t border-border pt-4 text-left">
    <p className="flex items-center gap-2 text-xs font-semibold text-primary"><Sparkles className="size-4" aria-hidden="true"/>Thought of the Day</p>
    <blockquote className="text-sm font-medium leading-relaxed text-foreground">{note??'…'}</blockquote>
  </aside>;
  return <aside aria-label="Thought of the day" className="relative isolate overflow-hidden border-y border-border bg-muted text-spark-ink sm:min-h-80">
    <img src={sparkPicture} alt="Determined sprinter accelerating forward in bright daylight" className="h-auto w-full sm:absolute sm:inset-0 sm:-z-10 sm:h-full sm:object-cover sm:object-top" />
    <div className="flex min-h-64 w-full max-w-xl flex-col justify-center px-4 py-7 sm:min-h-80 sm:w-2/3 sm:px-8">
      <p className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase"><Sparkles className="size-4" aria-hidden="true"/>Thought of the day</p>
      <Quote className="mb-2 size-6 opacity-60" aria-hidden="true"/>
      <blockquote className="max-w-md text-base font-medium leading-relaxed sm:text-2xl">{note ?? '…'}</blockquote>
      <p className="mt-4 text-xs font-semibold">Serving Foxes · Focus. Courage. Forward.</p>
    </div>
  </aside>;
}