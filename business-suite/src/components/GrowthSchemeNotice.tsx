import * as Dialog from '@radix-ui/react-dialog';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ArrowUpRight, CheckCheck, Clock, Loader2, TrendingUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useMyShift } from '@/hooks/useMyShift';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { canAcknowledgeGrowth, GROWTH_ACKNOWLEDGED_DESTINATION, GROWTH_ANNOUNCEMENT_SECTIONS, GROWTH_ANNOUNCEMENT_URL, GROWTH_SCHEME_SECONDS, GROWTH_SCHEME_SECTIONS, GROWTH_SCHEME_URL, growthNoticeSchema, growthSecondsRemaining, isGrowthWeek, isGrowthShiftWindow } from '@/lib/growth-scheme';

export function GrowthSchemeNotice() {
  const { user, isApproved, isAdmin, signOut } = useAuth();
  const shift = useMyShift();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const eligible = isApproved && !isAdmin && !!shift.open && now !== null && isGrowthWeek(now) && isGrowthShiftWindow(shift.open.started_at, now);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const key = ['growth-scheme-notice', user?.id, shift.open?.id];
  const notice = useQuery({
    queryKey: key, enabled: eligible && !!user, retry: 1,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const result = await supabase.rpc('growth_scheme_begin');
      if (result.error) throw new Error('The notice could not load. Please retry.');
      return growthNoticeSchema.parse(result.data);
    },
  });
  const [remaining, setRemaining] = useState(GROWTH_SCHEME_SECONDS);
  useEffect(() => {
    if (!notice.data) return;
    const initial = notice.data.remainingSeconds;
    const start = performance.now();
    setRemaining(initial);
    const timer = window.setInterval(() => setRemaining(growthSecondsRemaining(initial, performance.now() - start)), 250);
    return () => window.clearInterval(timer);
  }, [notice.data, notice.dataUpdatedAt]);
  const acknowledge = useMutation({
    mutationFn: async () => {
      if (!canAcknowledgeGrowth(remaining)) throw new Error('Please wait for the five-minute reading time.');
      const result = await supabase.rpc('growth_scheme_acknowledge');
      if (result.error) throw new Error(result.error.message);
      return result.data;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: ['growth-scheme-report'] }),
        queryClient.invalidateQueries({ queryKey: ['app-notifications'] }),
      ]);
      await navigate({ to: GROWTH_ACKNOWLEDGED_DESTINATION });
    },
  });
  if (!user || !eligible || notice.data === null || notice.data?.acknowledgedAt) return null;
  const ready = !!notice.data && canAcknowledgeGrowth(remaining);
  const time = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`;

  return <Dialog.Root open>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[100] bg-background" />
      <Dialog.Content data-growth-notice className="fixed inset-0 z-[101] flex min-w-0 flex-col bg-background text-foreground outline-none" onEscapeKeyDown={e => e.preventDefault()} onPointerDownOutside={e => e.preventDefault()} onInteractOutside={e => e.preventDefault()}>
        <div className="shrink-0 border-b border-border bg-card px-5 py-4 sm:px-8">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col items-start gap-2">
              <Button asChild variant="link" className="h-auto max-w-full whitespace-normal p-0 text-left">
                <a href={GROWTH_SCHEME_URL} target="_blank" rel="noopener noreferrer">British Business Bank · Growth Guarantee Scheme <ArrowUpRight className="size-4 shrink-0" /></a>
              </Button>
              <Button asChild variant="link" className="h-auto max-w-full whitespace-normal p-0 text-left">
                <a href={GROWTH_ANNOUNCEMENT_URL} target="_blank" rel="noopener noreferrer">GOV.UK · Chancellor’s small-business finance announcement <ArrowUpRight className="size-4 shrink-0" /></a>
              </Button>
            </div>
            <span className="text-xs font-medium text-muted-foreground">Serving Foxes · Team briefing</span>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-7 sm:px-8 sm:py-10">
          <div className="mx-auto max-w-5xl">
            <div className="mb-4 flex items-center gap-3 text-success"><TrendingUp className="growth-scheme-motion size-8" aria-hidden="true" /><span className="text-sm font-semibold">Know the opportunity. Help businesses grow.</span></div>
            <Dialog.Title className="max-w-3xl font-display text-3xl font-bold sm:text-5xl">Growth Guarantee Scheme</Dialog.Title>
            <Dialog.Description className="mt-4 max-w-3xl text-lg leading-relaxed text-muted-foreground">A government-backed route to finance for viable UK businesses — giving lenders more confidence to support their next move.</Dialog.Description>
            <div className="my-7 grid grid-cols-1 gap-5 border-y border-border py-6 sm:grid-cols-3">
              <div><p className="text-3xl font-bold text-primary">Up to £2m</p><p className="mt-1 text-sm text-muted-foreground">Usually per business group</p></div>
              <div><p className="text-3xl font-bold text-success">70%</p><p className="mt-1 text-sm text-muted-foreground">Government guarantee to the lender</p></div>
              <div><p className="text-3xl font-bold text-foreground">100%</p><p className="mt-1 text-sm text-muted-foreground">Borrower remains liable for the debt</p></div>
            </div>
            <div className="grid gap-x-10 gap-y-7 md:grid-cols-2">
              {GROWTH_SCHEME_SECTIONS.map((section, index) => <section key={section.title} className="border-t border-border pt-4">
                <p className="mb-2 text-xs font-semibold text-primary">{String(index + 1).padStart(2, '0')}</p>
                <h2 className="text-lg font-semibold">{section.title}</h2>
                <p className="mt-2 text-sm leading-7 text-muted-foreground">{section.text}</p>
              </section>)}
            </div>
            <section className="mt-10 border-t-2 border-primary pt-7">
              <p className="text-sm font-semibold text-success">HM Treasury · 13 July 2026</p>
              <h2 className="mt-2 text-2xl font-bold sm:text-3xl">Billions more in finance for small businesses</h2>
              <p className="mt-3 max-w-3xl text-base leading-7 text-muted-foreground">The Chancellor’s package aims to help more ambitious businesses invest, create jobs and grow — through an expanded GGS, innovation finance, community lending and export support.</p>
              <div className="mt-6 grid gap-x-10 gap-y-7 md:grid-cols-2">
                {GROWTH_ANNOUNCEMENT_SECTIONS.map(section => <section key={section.title} className="border-t border-border pt-4"><h3 className="text-lg font-semibold">{section.title}</h3><p className="mt-2 text-sm leading-7 text-muted-foreground">{section.text}</p></section>)}
              </div>
            </section>
            <p className="mt-8 border-t border-border pt-4 text-xs leading-6 text-muted-foreground">Based on the British Business Bank scheme information supplied for this team briefing. Scheme eligibility, subsidy limits and lending terms must be confirmed with an accredited lender.</p>
          </div>
        </div>
        <footer className="shrink-0 border-t border-border bg-card px-5 py-4 sm:px-8">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm"><Clock className="size-4 text-primary" /><span>{ready ? 'Ready to acknowledge' : <>Reading time remaining <strong className="tabular-nums">{time}</strong></>}</span></div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => void signOut()}>Sign out</Button>
              {notice.isError ? <Button variant="outline" onClick={() => void notice.refetch()}>Retry</Button> : null}
              <Button disabled={!ready || acknowledge.isPending} onClick={() => acknowledge.mutate()}>
                {acknowledge.isPending || notice.isPending ? <Loader2 className="size-4 animate-spin" /> : <CheckCheck className="size-4" />} Acknowledged
              </Button>
            </div>
          </div>
          {(notice.isError || acknowledge.isError) && <p role="alert" className="mx-auto mt-2 max-w-5xl text-sm text-destructive">{acknowledge.error?.message ?? notice.error?.message}</p>}
        </footer>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}