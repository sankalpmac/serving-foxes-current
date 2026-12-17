import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { LeadTimelineSheet, type TimelineLead } from "@/components/LeadTimelineSheet";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import type { AnalyticsRange } from "@/lib/analytics-period";
import { PERFORMANCE_RECORD_TITLES, performanceLeadFilter, usesCallerHistory, type PerformanceRecordKind } from "@/lib/performance-records";

const PAGE = 50;
type RecordRow = { id: string; lead: TimelineLead | null; phone?: string | null; at?: string | undefined; seconds?: number; outcome?: string | null };

export function PerformanceRecordsSheet({ member, kind, range, days, tz, canOpenLeads, onClose }: {
  member: string; kind: PerformanceRecordKind; range?: AnalyticsRange | undefined; days?: string[] | undefined; tz: string; canOpenLeads: boolean; onClose: () => void;
}) {
  const [page, setPage] = useState(0);
  const [lead, setLead] = useState<TimelineLead | null>(null);
  const { data, isPending, error, isFetching, refetch } = useQuery({
    queryKey: ["performance-records", member, kind, range?.start, range?.end, days, tz, page],
    queryFn: async (): Promise<{ rows: RecordRow[]; count: number }> => {
      if (!canOpenLeads) throw new Error("Detailed records are available for your own leads only.");
      const from = page * PAGE;
      if (kind === "interested" && range) {
        const r = await supabase.rpc("performance_interested_page", { p_user: member, p_tz: tz, p_page: page, ...(range.allTime ? {} : { p_start: range.start, p_end: range.end }), ...(days ? { p_days: days } : {}) });
        if (r.error) throw r.error;
        return r.data as unknown as { rows: RecordRow[]; count: number };
      }
      if (!range && usesCallerHistory(kind)) {
        const r = await supabase.rpc("performance_caller_page", { p_user: member, p_kind: kind, p_page: page });
        if (r.error) throw r.error;
        return r.data as unknown as { rows: RecordRow[]; count: number };
      }
      if (kind === "real") {
        let query = supabase.from("voiso_calls").select("id, lead_id, to_number, started_at, talk_seconds", { count: "exact" })
          .eq("member_id", member).eq("is_real", true).in("subtype", ["outbound", "click_to_call"]);
        if (range && !range.allTime) query = query.gte("started_at", range.start).lt("started_at", range.end);
        const result = await query.order("started_at", { ascending: false }).order("id").range(from, from + PAGE - 1);
        if (result.error) throw result.error;
        const calls = result.data ?? [];
        const ids = [...new Set(calls.flatMap((c) => c.lead_id ? [c.lead_id] : []))];
        const leads = ids.length ? await supabase.from("leads").select("*").in("id", ids) : null;
        if (leads?.error) throw leads.error;
        const byId = new Map((leads?.data ?? []).map((l) => [l.id, l]));
        return { count: result.count ?? 0, rows: calls.map((c) => ({ id: c.id, lead: c.lead_id ? byId.get(c.lead_id) ?? null : null, phone: c.to_number, at: c.started_at, seconds: c.talk_seconds })) };
      }
      if (kind === "logged" || (range && (kind === "connected" || kind === "interested"))) {
        let query = supabase.from("call_logs").select("id, lead_id, created_at, outcome", { count: "exact" }).eq("caller_id", member);
        if (range && !range.allTime) query = query.gte("created_at", range.start).lt("created_at", range.end);
        if (kind === "connected") query = query.in("outcome", ["interested", "not interested", "callback"]);
        if (kind === "interested") query = query.eq("outcome", "interested");
        const r = await query.order("created_at", { ascending: false }).order("id").range(from, from + PAGE - 1);
        if (r.error) throw r.error;
        const ids = [...new Set((r.data ?? []).map(c => c.lead_id))];
        const leads = ids.length ? await supabase.from("leads").select("*").in("id", ids) : null;
        if (leads?.error) throw leads.error;
        const byId = new Map((leads?.data ?? []).map(l => [l.id, l]));
        return { count: r.count ?? 0, rows: (r.data ?? []).map(c => ({ id: c.id, lead: byId.get(c.lead_id) ?? null, at: c.created_at, outcome: c.outcome })) };
      }
      // Work queues show current assigned leads; activity uses caller history above.
      let query = supabase.from("leads").select("*", { count: "exact" }).eq("assigned_to", member);
      const filter = performanceLeadFilter(kind);
      for (const column of filter.nulls ?? []) query = query.is(column, null);
      if (filter.or) query = query.or(filter.or);
      if (filter.outcomes) query = query.in("last_call_outcome", filter.outcomes);
      const result = await query.order("created_at", { ascending: false }).order("id").range(from, from + PAGE - 1);
      if (result.error) throw result.error;
      return { count: result.count ?? 0, rows: (result.data ?? []).map((l) => ({ id: l.id, lead: l, at: l.last_called_at ?? undefined, outcome: l.last_call_outcome })) };
    },
  });
  return <>
    <Sheet open onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent className="flex flex-col overflow-y-auto sm:max-w-lg">
        <SheetHeader className="text-left">
          <SheetTitle>{PERFORMANCE_RECORD_TITLES[kind]}</SheetTitle>
          <SheetDescription>{range?.label ?? "Overall"} · {data ? `${data.count.toLocaleString()} records` : "Loading…"}</SheetDescription>
        </SheetHeader>
        {isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : error ? <div role="alert" className="space-y-2 text-sm text-destructive"><p>Could not load records: {error.message}</p><Button variant="outline" onClick={() => void refetch()}>Retry</Button></div> : !data?.rows.length ? <p className="text-sm text-muted-foreground">No records here.</p> : <ul className="divide-y divide-border rounded-md border border-border">
          {data.rows.map((row) => <li key={row.id}>
            <Button variant="ghost" disabled={!canOpenLeads || !row.lead} onClick={() => { if (row.lead) setLead(row.lead); }} className="h-auto min-h-16 w-full justify-between whitespace-normal rounded-none px-3 py-3 text-left disabled:opacity-100">
              <span className="min-w-0"><span className="block truncate text-sm font-medium">{row.lead?.full_name ?? row.phone ?? "Unmatched call"}</span><span className="block break-words text-xs text-muted-foreground">{[row.lead?.company, row.phone ?? row.lead?.phone ?? row.lead?.email].filter(Boolean).join(" · ")}</span></span>
              <span className="shrink-0 text-right text-xs text-muted-foreground">{row.at && <span className="block">{new Date(row.at).toLocaleString()}</span>}{row.seconds !== undefined && <span className="block">{row.seconds}s talk</span>}{row.outcome && <span className="block capitalize">{row.outcome}</span>}</span>
            </Button>
          </li>)}
        </ul>}
        {data && data.count > PAGE && <div className="flex items-center justify-between gap-2"><Button variant="outline" size="icon" aria-label="Previous records" disabled={page === 0 || isFetching} onClick={() => setPage((n) => n - 1)}><ChevronLeft /></Button><span className="text-xs text-muted-foreground">{page * PAGE + 1}–{Math.min((page + 1) * PAGE, data.count)} of {data.count.toLocaleString()}</span><Button variant="outline" size="icon" aria-label="Next records" disabled={(page + 1) * PAGE >= data.count || isFetching} onClick={() => setPage((n) => n + 1)}><ChevronRight /></Button></div>}
      </SheetContent>
    </Sheet>
    <LeadTimelineSheet lead={lead} onClose={() => setLead(null)} />
  </>;
}