import { useInfiniteQuery, type InfiniteData } from "@tanstack/react-query";
import { useState } from "react";
import { CalendarClock, ChevronDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LeadTimelineSheet, type TimelineLead } from "@/components/LeadTimelineSheet";
import { scheduleProspectsQuery, canViewAgentSchedule, type ProspectFilter } from "@/lib/prospect-schedule";
import { ProspectChannelSchedule } from './ProspectChannelSchedule';
import { FollowUpProcessSelect } from './FollowUpProcessSelect';
type ProspectPage = { rows: Awaited<ReturnType<typeof scheduleProspectsQuery>>['data']; count: number; counts: Record<string,number> };

export function ProspectSchedulePanel({ member, canOpenLeads }: { member: string; canOpenLeads: boolean }) {
  const { user, isAdmin } = useAuth();
  const allowed = canOpenLeads && canViewAgentSchedule(user?.id, member, isAdmin);
  const [direction,setDirection]=useState<'inbound'|'outbound'>('outbound');
  const [scenario, setScenario] = useState<ProspectFilter>("all");
  const [chosen, setChosen] = useState("");
  const [timeline, setTimeline] = useState<TimelineLead | null>(null);
  const prospects = useInfiniteQuery<ProspectPage, Error, InfiniteData<ProspectPage>, readonly unknown[], number>({
    queryKey: ["performance-schedule-prospects", "under-13", "dropdown", member, scenario,direction],
    enabled: allowed,
    staleTime: 30_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: false,
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) => pages.length * 50 < lastPage.count && lastPage.rows.length > 0 ? pages.length : undefined,
    queryFn: async ({pageParam}) => {
      const r = await scheduleProspectsQuery(supabase, member, scenario, pageParam,direction);
      if (r.error) throw r.error;
      return { rows: r.data ?? [], count: r.count ?? 0,counts:r.counts };
    },
  });
  const rows = [...new Map((prospects.data?.pages.flatMap(p => p.rows) ?? []).map(l => [l.id,l])).values()];
  const firstPage = prospects.data?.pages[0];
  const lead = allowed ? rows.find(l => l.id === chosen) ?? rows[0] : undefined;

  return <section className="space-y-4 border-y border-border py-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 text-base font-semibold"><CalendarClock className="size-4 text-primary" />Prospect follow-up schedule</h2><Tabs value={scenario} onValueChange={v => { if (v === "all" || v === "interested" || v === "callback") { setScenario(v); setChosen(""); } }}><TabsList className="h-auto flex-wrap"><TabsTrigger value="all">All contacts</TabsTrigger><TabsTrigger value="interested">Interested prospects</TabsTrigger><TabsTrigger value="callback">Callbacks</TabsTrigger></TabsList></Tabs></div>
    <Tabs value={direction} onValueChange={v=>{if(v==='inbound'||v==='outbound'){setDirection(v);setChosen("");}}}><TabsList><TabsTrigger value="inbound">Inbound ({firstPage?.counts['inbound']??0})</TabsTrigger><TabsTrigger value="outbound">Outbound ({firstPage?.counts['outbound']??0})</TabsTrigger></TabsList></Tabs>
    {!allowed ? <p className="text-sm text-muted-foreground">Select your own prospects to prepare follow-ups.</p> : <>
      {prospects.error ? <p role="alert" className="text-sm text-destructive">{prospects.error.message}</p> : <div className="flex flex-wrap items-center gap-2">
        <Select value={lead?.id ?? ""} onValueChange={setChosen}><SelectTrigger className="w-full sm:w-96 [&>span]:truncate" aria-label="Choose prospect"><SelectValue placeholder={prospects.isPending ? "Loading prospects…" : "No prospects in this group"} /></SelectTrigger><SelectContent className="max-h-80 max-w-[calc(100vw-2rem)]" onScrollCapture={e=>{const target=e.target;if(target instanceof HTMLElement && target.scrollHeight-target.scrollTop-target.clientHeight<80 && prospects.hasNextPage && !prospects.isFetching)void prospects.fetchNextPage();}}>{rows.map(l => <SelectItem className="max-w-lg whitespace-normal" key={l.id} value={l.id}>{l.full_name}{l.company ? ` · ${l.company}` : ""}{l.phone ? ` · ${l.phone}` : ""}</SelectItem>)}{prospects.hasNextPage&&<div className="border-t border-border p-2"><Button className="w-full" variant="ghost" size="sm" disabled={prospects.isFetching} onClick={()=>void prospects.fetchNextPage()}><ChevronDown/>{prospects.isFetchingNextPage?'Loading contacts…':`More contacts · ${rows.length} of ${firstPage?.count??0}`}</Button></div>}</SelectContent></Select>
        <span className="text-xs text-muted-foreground">{prospects.isPending ? "Loading…" : `${firstPage?.count ?? 0} ${scenario === "interested" ? "interested prospects" : scenario === "callback" ? "callbacks" : "contacts"} · all time`}</span>
        {lead && <Button variant="outline" onClick={() => setTimeline(lead)}>Open prospect</Button>}
        {lead && <FollowUpProcessSelect leadId={lead.id}/>}
      </div>}
      {lead && <ProspectChannelSchedule leadId={lead.id} showProcess={false}/>}

    </>}
    <LeadTimelineSheet lead={timeline} onClose={() => setTimeline(null)} />
  </section>;
}