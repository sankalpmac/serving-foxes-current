import { FollowUpAnalytics } from "@/components/FollowUpHub";
import { InboundAnalytics } from "@/components/InboundInbox";
import { DirectorConfirmAnalytics } from "@/components/DirectorConfirmAnalytics";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ChevronDown, ChevronLeft, ChevronRight, DatabaseBackup, Download, Loader2, Mail, MailOpen, Phone, PhoneCall, Target, UserCheck, Users, UserX } from "lucide-react";
import { downloadCsv, todayStamp } from "@/lib/csv-export";
import { useEffect, useMemo, useState } from "react";

import { LeadTimelineSheet, type TimelineLead } from "@/components/LeadTimelineSheet";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { analyticsRange, callerCallMetrics, callerFunnel, moveAnalyticsPeriod, periodAttempts, recordedAnalyticsDays, type AnalyticsPeriod, type AnalyticsRange } from "@/lib/analytics-period";

import { AppShell } from "@/components/AppShell";
import { CsvSourcesAnalytics } from "@/components/CsvSourcesAnalytics";
import { FullBackupButton } from "@/components/FullBackupButton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";

export const Route = createFileRoute("/analytics")({
  head: () => ({
    meta: [
      { title: "Data Analytics — Serving Foxes Ops" },
      { name: "description", content: "Admin analytics for marketing: lead assignments, call outcomes and caller activity." },
      { property: "og:title", content: "Data Analytics — Serving Foxes Ops" },
      { property: "og:description", content: "Lead assignments, call outcomes and caller activity at a glance." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AnalyticsPage,
});

type Caller = {
  id: string;
  name: string;
  email: string;
  total: number;
  called_by_caller: number;
  called_still_assigned?: number;
  statuses: Record<string, number>;
  outcomes: Record<string, number>;
  days: Record<string, number>;
};
type Data = {
  total_leads: number;
  assigned_leads: number;
  outcomes: Record<string, number>;
  callers: Caller[];
};

const OUTCOME_ORDER = ["interested", "not interested", "callback", "voicemail", "no answer", "busy", "wrong number", "not called yet"];
const CONNECTED = ["interested", "not interested", "callback"];
const NOT_CONNECTED = ["voicemail", "no answer", "busy", "wrong number"];
const STATUS_LABEL: Record<string, string> = { not_called: "Not called", assigned: "Assigned", called: "Called", new: "New" };
const OUTCOME_TONE: Record<string, string> = {
  interested: "bg-success",
  busy: "bg-chart-5",
  "wrong number": "bg-muted-foreground",
  callback: "bg-warning",
  voicemail: "bg-chart-3",
  "no answer": "bg-muted-foreground/40",
  "not interested": "bg-destructive",
  "not called yet": "bg-muted-foreground/25",
};

function sortOutcomes(o: Record<string, number>) {
  return Object.entries(o).sort((a, b) => {
    const ia = OUTCOME_ORDER.indexOf(a[0]);
    const ib = OUTCOME_ORDER.indexOf(b[0]);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
}

// Always show every outcome option, even at zero (so e.g. "Interested" is visible before first use).
function allOutcomes(o: Record<string, number>) {
  const entries: Array<[string, number]> = OUTCOME_ORDER.map((k) => [k, o[k] ?? 0]);
  for (const [k, v] of Object.entries(o)) if (!OUTCOME_ORDER.includes(k)) entries.push([k, v]);
  return entries;
}
const cap = (s: string) => (s === "no answer" ? "No answer, no voicemail" : s.charAt(0).toUpperCase() + s.slice(1));
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function exportSummary(data: Data, range: AnalyticsRange) {
  const outs = OUTCOME_ORDER.filter((o) => o !== "not called yet");
  const rows: Array<Array<string | number>> = [
    ["Period", range.label],
    ["Overview · current inventory"],
    ["Total leads", data.total_leads],
    ["Assigned leads", data.assigned_leads],
    ["Unassigned leads", data.total_leads - data.assigned_leads],
    [],
    ["Outcome", "Leads"],
    ...allOutcomes(data.outcomes).map(([k, v]) => [cap(k), v]),
    [],
    ["Caller", "Email", "Assigned now", "Leads called by this caller", "Connected by this caller", "Interested with this caller", ...outs.map(cap), "Call attempts (selected period)"],
    ...data.callers.map((c) => {
      const called = callerCallMetrics(c, range).calledLeads;
      const connected = CONNECTED.reduce((s, k) => s + (c.outcomes[k] ?? 0), 0);
      return [
        c.name,
        c.email,
        c.total,
        called,
        connected,
        c.outcomes["interested"] ?? 0,
        ...outs.map((o) => c.outcomes[o] ?? 0),
        periodAttempts(c.days, range),
      ];
    }),
  ];
  downloadCsv(`marketing_analytics_summary_${todayStamp()}.csv`, rows);
}

function exportDaily(data: Data, range: AnalyticsRange) {
  const dates = recordedAnalyticsDays(data.callers, range);
  const rows: Array<Array<string | number>> = [
    ["Period", range.label],
    ["Date", ...data.callers.map((c) => c.name), "Total call attempts"],
    ...dates.map((d) => {
      const vals = data.callers.map((c) => c.days[d] ?? 0);
      return [d, ...vals, vals.reduce((s, v) => s + v, 0)];
    }),
  ];
  downloadCsv(`marketing_daily_call_attempts_${todayStamp()}.csv`, rows);
}

function AnalyticsPage() {
  const { isAdmin } = useAuth();
  const [period, setPeriod] = useState<AnalyticsPeriod>("month");
  const [anchor, setAnchor] = useState<Date | null>(null);
  const [tab, setTab] = useState("marketing");
  useEffect(() => setAnchor(new Date()), []);
  const range = useMemo(() => anchor ? analyticsRange(period, anchor) : null, [period, anchor]);
  const { data, isLoading, error } = useQuery({
    queryKey: ["marketing-analytics", range?.start, range?.end],
    enabled: Boolean(range),
    queryFn: async () => {
      if (!range) throw new Error("Choose a period");
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const { data, error } = range.allTime
        ? await supabase.rpc("marketing_analytics_all_time", { p_timezone: timezone })
        : await supabase.rpc("marketing_analytics_period", { p_start: range.start, p_end: range.end, p_timezone: timezone });
      if (error) throw error;
      return data as Data;
    },
  });

  const exportMenu = ({ run, busy, count }: { run?: () => Promise<void>; busy: boolean; count: number }) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline" disabled={busy}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
                {busy ? `Exporting… ${count.toLocaleString()}` : "Export"}
                <ChevronDown className="size-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {isAdmin && run ? <><DropdownMenuItem disabled={busy} onSelect={() => { void run(); }}>
                <DatabaseBackup /> Detailed backup
              </DropdownMenuItem>
              <DropdownMenuSeparator /></> : null}
              <DropdownMenuItem disabled={!data || !range} onSelect={() => { if (data && range) exportSummary(data, range); }}>
                <Download /> Export summary
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!data || !range} onSelect={() => { if (data && range) exportDaily(data, range); }}>
                <Download /> Export daily activity
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        );
  return (
    <AppShell
      title="Data Analytics"
      actions={isAdmin ? <FullBackupButton analytics renderAction={exportMenu} /> : exportMenu({ busy: false, count: 0 })}
    >
      <Tabs value={tab} onValueChange={setTab} className="@container">
        <div className="mb-3 grid min-w-0 gap-3 @[860px]:grid-cols-[auto_minmax(0,1fr)] @[860px]:items-center">
        <TabsList className="h-8 w-fit shrink-0">
          <TabsTrigger value="marketing">Marketing</TabsTrigger>
          <TabsTrigger value="csv">By CSV</TabsTrigger>
          <TabsTrigger value="follow-ups">Follow-ups</TabsTrigger>
        </TabsList>
        {tab === "marketing" && <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
            <ToggleGroup type="single" variant="default" size="sm" className="w-fit shrink-0 gap-0.5 rounded-md border border-border bg-secondary p-0.5 [&>button]:h-7 [&>button]:rounded-sm [&>button]:px-3 [&>button]:text-xs [&>button]:text-muted-foreground [&>button]:data-[state=on]:bg-card [&>button]:data-[state=on]:text-primary [&>button]:data-[state=on]:font-semibold" aria-label="Analytics period" value={period} onValueChange={(value) => { if (value === "day" || value === "week" || value === "month" || value === "all") setPeriod(value); }}>
              <ToggleGroupItem value="day" aria-label="Day">Day</ToggleGroupItem>
              <ToggleGroupItem value="week" aria-label="Week">Week</ToggleGroupItem>
              <ToggleGroupItem value="month" aria-label="Month">Month</ToggleGroupItem>
              <ToggleGroupItem value="all" aria-label="All time">All time</ToggleGroupItem>
            </ToggleGroup>
          {!range?.allTime && <div className="flex min-w-0 items-center gap-1">
            <div className="flex min-w-0 flex-1 items-center gap-0.5 rounded-md border border-border bg-card">
              <Button variant="ghost" size="icon" className="size-8 shrink-0" title="Previous period" aria-label="Previous period" disabled={!anchor} onClick={() => anchor && setAnchor(moveAnalyticsPeriod(period, anchor, -1))}><ChevronLeft className="size-4" /></Button>
              <span className="min-w-0 flex-1 truncate text-center text-xs font-medium sm:w-36">{range?.label ?? "Loading…"}</span>
              <Button variant="ghost" size="icon" className="size-8 shrink-0" title="Next period" aria-label="Next period" disabled={!anchor} onClick={() => anchor && setAnchor(moveAnalyticsPeriod(period, anchor, 1))}><ChevronRight className="size-4" /></Button>
            </div>
            <Input type="date" aria-label="Analytics date" className="h-8 w-8 shrink-0 border-0 bg-transparent px-1 text-transparent [&::-webkit-datetime-edit]:hidden" title="Choose date" value={anchor ? dayKey(anchor) : ""} onChange={(event) => { if (event.target.value) setAnchor(new Date(`${event.target.value}T12:00:00`)); }} />
            <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => setAnchor(new Date())}>Today</Button>
          </div>}
        </div>}
        </div>
        <TabsContent value="marketing" className="mt-0">
          {isLoading ? (
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          ) : error || !data || !range ? (
            <p className="text-sm text-destructive">Could not load analytics.</p>
          ) : (
            <MarketingAnalytics key={`${range.start}-${range.end}`} data={data} range={range} />
          )}
        </TabsContent>
        <TabsContent value="follow-ups" className="mt-0 space-y-8"><InboundAnalytics/><DirectorConfirmAnalytics/><FollowUpAnalytics/></TabsContent>
        <TabsContent value="csv" className="mt-0">
          <CsvSourcesAnalytics />
        </TabsContent>
      </Tabs>
    </AppShell>
  );
}

function Kpi({ icon: Icon, label, value, sub }: { icon: typeof Users; label: string; value: number | string; sub?: string }) {
  const tone = /Interested|Reply rate/.test(label) ? "green" : /Assigned|Energy/.test(label) ? "cyan" : /Call attempts|Email replies/.test(label) ? "pink" : /Unassigned/.test(label) ? "warning" : "blue";
  return (
    <div className="dashboard-metric flex min-h-28 items-start gap-2.5 px-3 py-3" data-tone={tone}>
      <Icon className="metric-icon" />
      <div className="min-w-0">
        <p className="text-xs font-medium text-foreground">{label}</p>
        <p className="metric-value mt-2 font-display text-2xl font-semibold leading-tight tabular-nums">
          {typeof value === "number" ? value.toLocaleString() : value}
          {sub && <span className="mt-1 block text-[11px] font-normal text-muted-foreground">{sub}</span>}
        </p>
      </div>
    </div>
  );
}

function EmailKpis({ range }: { range: AnalyticsRange }) {
  const { data } = useQuery({
    queryKey: ["analytics", "lead-emails", range.start, range.end],
    queryFn: async () => {
      const count = async (table: "lead_emails" | "lead_email_replies", kind?: string) => {
        let q = supabase.from(table).select("id", { count: "exact", head: true });
        if (kind) q = q.eq("kind", kind);
        if (!range.allTime) q = q.gte(table === "lead_emails" ? "sent_at" : "received_at", range.start).lt(table === "lead_emails" ? "sent_at" : "received_at", range.end);
        const { count: n, error } = await q;
        if (error) throw error;
        return n ?? 0;
      };
      const [funding, energy, replies] = await Promise.all([count("lead_emails", "funding"), count("lead_emails", "energy"), count("lead_email_replies")]);
      return { funding, energy, replies };
    },
  });
  if (!data) return null;
  const sent = data.funding + data.energy;
  const rate = sent ? Math.round((data.replies / sent) * 100) : 0;
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <Kpi icon={Mail} label="Funding emails sent" value={data.funding} />
      <Kpi icon={Mail} label="Energy emails sent" value={data.energy} />
      <Kpi icon={MailOpen} label="Email replies" value={data.replies} />
      <Kpi icon={Target} label="Reply rate" value={`${rate}%`} />
    </div>
  );
}

function MarketingAnalytics({ data, range }: { data: Data; range: AnalyticsRange }) {
  const unassigned = data.total_leads - data.assigned_leads;
  const assignedPct = data.total_leads ? Math.round((data.assigned_leads / data.total_leads) * 100) : 0;
  const allDays = useMemo(() => {
    const merged: Record<string, number> = {};
    for (const c of data.callers) for (const [k, v] of Object.entries(c.days)) merged[k] = (merged[k] ?? 0) + v;
    return merged;
  }, [data.callers]);
  const attempts = periodAttempts(allDays, range);
  const interested = data.outcomes["interested"] ?? 0;
  const calledTotal = Object.entries(data.outcomes)
    .filter(([k]) => k !== "not called yet")
    .reduce((a, [, v]) => a + v, 0);
  const interestRate = calledTotal ? Math.round((interested / calledTotal) * 100) : 0;
  const outcomeMax = Math.max(1, ...Object.values(data.outcomes));
  const [openOutcome, setOpenOutcome] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi icon={Users} label="Total leads · current" value={data.total_leads} />
        <Kpi icon={UserCheck} label="Assigned · current" value={data.assigned_leads} sub={`${assignedPct}%`} />
        <Kpi icon={UserX} label="Unassigned · current" value={unassigned} />
        <Kpi icon={PhoneCall} label="Logged call attempts" value={attempts} />
        <Kpi icon={Phone} label="Called leads · assigned" value={calledTotal} />
        <Kpi icon={Target} label="Interested rate" value={`${interestRate}%`} sub={`${interested.toLocaleString()} leads`} />
      </div>
      <EmailKpis range={range} />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Outcomes bar chart */}
        <section className="dashboard-chart border-y border-border py-4" data-tone="green">
          <h2 className="mb-3 font-display text-sm font-semibold">Latest outcomes · {range.label}</h2>
          <div className="space-y-1.5">
            {[
              { label: "Connected", keys: CONNECTED },
              { label: "Not connected", keys: NOT_CONNECTED },
              { label: null, keys: ["not called yet"] },
            ].map((g) => {
              const all = allOutcomes(data.outcomes);
              const rows = g.label ? all.filter(([k]) => g.keys.includes(k)) : all.filter(([k]) => !CONNECTED.includes(k) && !NOT_CONNECTED.includes(k));
              const sum = rows.reduce((a, [, v]) => a + v, 0);
              return (
                <div key={g.label ?? "rest"} className={cn("space-y-1.5", g.label ? "" : "border-t pt-2")}>
                  {g.label ? (
                    <p className="flex justify-between pt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <span>{g.label}</span>
                      <span className="tabular-nums">{sum.toLocaleString()}</span>
                    </p>
                  ) : null}
            {rows.map(([k, v]) => {
              const pct = calledTotal ? (v / calledTotal) * 100 : 0;
              return (
                <div key={k} className="group flex items-center gap-2 text-xs">
                  <span className="w-28 shrink-0 truncate pl-3 text-muted-foreground sm:w-36">{cap(k)}</span>
                  <div className="h-4 min-w-0 flex-1 overflow-hidden rounded-sm bg-muted/60">
                    <div
                      className={cn("h-full rounded-sm transition-all", OUTCOME_TONE[k] ?? "bg-primary/70")}
                      style={{ width: `${Math.max(v > 0 ? 1.5 : 0, (v / outcomeMax) * 100)}%` }}
                    />
                  </div>
                  <Button variant="ghost"
                    type="button"
                    disabled={v === 0}
                    onClick={() => setOpenOutcome(k)}
                    title={v ? `Show ${cap(k)} leads` : undefined}
                    className="h-auto w-20 shrink-0 justify-end gap-1 rounded-sm p-0 text-right text-xs tabular-nums enabled:hover:text-primary disabled:opacity-100"
                  >
                    <b>{v.toLocaleString()}</b> <span className="text-muted-foreground">({pct.toFixed(1)}%)</span>
                  </Button>
                </div>
              );
            })}
                </div>
              );
            })}
          </div>
        </section>

        {/* Caller leaderboard */}
        <section className="dashboard-chart border-y border-border py-4" data-tone="pink">
          <h2 className="mb-3 font-display text-sm font-semibold">Leads called by each caller · {range.label}</h2>
          <div className="space-y-1.5">
            {data.callers
              .map((c) => ({ c, calls: callerCallMetrics(c, range).calledLeads }))
              .sort((a, b) => b.calls - a.calls)
              .map(({ c, calls }, i) => {
                const max = Math.max(1, ...data.callers.map((x) => callerCallMetrics(x, range).calledLeads));
                return (
                  <div key={c.id} className="flex items-center gap-2 text-xs">
                    <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full font-semibold",i===0?"bg-success/15 text-success":i===1?"bg-primary/15 text-primary":i===2?"bg-chart-5/15 text-chart-5":"bg-muted text-muted-foreground")}>{i + 1}</span>
                    <span className="w-28 shrink-0 truncate">{c.name}</span>
                    <div className="h-4 flex-1 overflow-hidden rounded-sm bg-muted/60">
                      <div className={cn("h-full rounded-sm",i===0?"bg-success":i%3===1?"bg-primary":"bg-chart-5")} style={{ width: `${Math.max(calls > 0 ? 1.5 : 0, (calls / max) * 100)}%` }} />
                    </div>
                    <span className="w-24 shrink-0 text-right tabular-nums">
                      <b>{calls.toLocaleString()}</b> <span className="text-muted-foreground">called leads</span>
                    </span>
                  </div>
                );
              })}
            {data.callers.length === 0 && <p className="text-xs text-muted-foreground">No callers yet.</p>}
          </div>
        </section>
      </div>

      <OutcomeLeadsSheet range={range} outcome={openOutcome} onClose={() => setOpenOutcome(null)} />

      {/* Per caller cards */}
      <section className="space-y-3">
        <h2 className="font-display text-sm font-semibold">Per caller</h2>
        <div className="grid gap-3 xl:grid-cols-2">
          {data.callers.map((c) => (
            <CallerCard key={c.id} caller={c} range={range} />
          ))}
          {data.callers.length === 0 && <p className="text-sm text-muted-foreground">No callers yet.</p>}
        </div>
      </section>
    </div>
  );
}

function CallerCard({ caller, range }: { caller: Caller; range: AnalyticsRange }) {
  const { loggedAttempts: attempts, calledLeads: called } = callerCallMetrics(caller, range);
  const interested = caller.outcomes["interested"] ?? 0;
  const interestRate = called ? Math.round((interested / called) * 100) : 0;

  return (
    <div className="dashboard-chart space-y-3 rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-baseline gap-2">
          <p className="text-sm font-semibold">{caller.name}</p>
          <p className="break-all text-[11px] text-muted-foreground">{caller.email}</p>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span>
            <b className="text-foreground">{caller.total.toLocaleString()}</b> assigned now
          </span>
          <span>
            <b className="text-foreground">{called.toLocaleString()}</b> called leads
          </span>
          <span>
            <b className="text-foreground">{attempts.toLocaleString()}</b> logged attempts
          </span>
          <span>
            <b className="text-foreground">{interestRate}%</b> interested
          </span>
        </div>
      </div>

      <CallerFunnel caller={caller} range={range} />

      <Heatmap days={caller.days} range={range} />
    </div>
  );
}

const FUNNEL_STAGES = [
  { key: "assigned", label: "Assigned · now", cls: "bg-chart-3" },
  { key: "kept", label: "Called · still theirs", cls: "bg-primary/40" },
  { key: "called", label: "Called leads", cls: "bg-primary/70" },
  { key: "connected", label: "Connected", cls: "bg-success/70" },
  { key: "interested", label: "Interested", cls: "bg-success" },
];

function CallerFunnel({ caller, range }: { caller: Caller; range: AnalyticsRange }) {
  const f = callerFunnel(caller, range);
  const values: Record<string, number> = { assigned: f.assigned, kept: f.kept, called: f.called, connected: f.connected, interested: f.interested };
  const rates: Record<string, number | null> = { assigned: null, kept: f.keptRate, called: null, connected: f.connectedRate, interested: f.interestedRate };
  const max = Math.max(1, ...Object.values(values));
  const [openStage, setOpenStage] = useState<string | null>(null);

  return (
    <div className="space-y-1">
      {FUNNEL_STAGES.map((s) => {
        const v = values[s.key] ?? 0;
        const conv = rates[s.key] ?? null;
        return (
          <Button variant="ghost"
            key={s.key}
            type="button"
            disabled={v === 0 || s.key === "kept"}
            onClick={() => setOpenStage(s.key)}
            title={s.key === "kept" ? "Leads this caller called in this period that are still assigned to them" : v ? `Show ${s.label.toLowerCase()} leads` : undefined}
            className="flex h-auto w-full items-center gap-2 rounded-sm p-0 text-left enabled:cursor-pointer enabled:hover:bg-muted/40 disabled:opacity-100"
          >
            <span className="w-28 shrink-0 text-[11px] text-muted-foreground">{s.label}</span>
            <div className="h-4 flex-1 rounded-sm bg-muted/60">
              <div
                className={cn("h-4 rounded-sm", s.cls)}
                style={{ width: `${v > 0 ? Math.max(2, (v / max) * 100) : 0}%` }}
              >
              </div>
            </div>
            <span className="w-16 shrink-0 text-right text-[10px] text-muted-foreground"><b className="mr-1 text-foreground">{v.toLocaleString()}</b>
              {conv !== null ? `${conv}%` : ""}
            </span>
          </Button>
        );
      })}
      {f.moved > 0 && <p className="pt-1 text-[11px] text-muted-foreground">{f.moved.toLocaleString()} of the called leads have since moved to another member or back to the pool, so called leads can be higher than assigned now.</p>}
      <FunnelLeadsSheet range={range} caller={caller} stage={openStage} onClose={() => setOpenStage(null)} />
    </div>
  );
}

const FUNNEL_PAGE = 50;

function FunnelLeadsSheet({ caller, stage, onClose, range }: { caller: Caller; stage: string | null; onClose: () => void; range: AnalyticsRange }) {
  const [limit, setLimit] = useState(FUNNEL_PAGE);
  const [lead, setLead] = useState<TimelineLead | null>(null);
  const stageLabel = FUNNEL_STAGES.find((s) => s.key === stage)?.label ?? "";
  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["analytics-funnel-leads", caller.id, stage, limit, range.start, range.end],
    enabled: Boolean(stage),
    placeholderData: (prev) => prev,
    queryFn: async () => {
      if (stage && stage !== "assigned") {
        const { data, error } = await supabase.rpc("analytics_caller_leads", {
          p_caller: caller.id, p_stage: stage, p_limit: limit,
          ...(range.allTime ? {} : { p_start: range.start, p_end: range.end }),
        });
        if (error) throw error;
        const result = data as unknown as { rows: (TimelineLead & { last_called_at: string | null })[]; count: number };
        return { rows: result.rows.map(l => ({ ...l, caller: caller.name })), count: result.count };
      }
      let q = supabase
        .from("leads")
        .select("id, full_name, email, phone, company, job_title, website, source, status, notes, call_status, last_call_outcome, last_called_at, created_at, assigned_to", { count: "exact" })
        .eq("assigned_to", caller.id);
      const { data, error, count } = await q
        .order("last_called_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .range(0, limit - 1);
      if (error) throw error;
      return { rows: (data ?? []).map((l) => ({ ...l, caller: caller.name })), count: count ?? 0 };
    },
  });
  const rows = data?.rows ?? [];
  return (
    <>
      <Sheet open={Boolean(stage)} onOpenChange={(o) => { if (!o) { onClose(); setLimit(FUNNEL_PAGE); } }}>
        <SheetContent className="flex flex-col gap-0 overflow-y-auto sm:max-w-lg">
          <SheetHeader className="text-left">
            <SheetTitle>
              {caller.name} · {stage === "called" ? stageLabel : `${stageLabel} leads`}
            </SheetTitle>
            <SheetDescription>
              {data ? `${data.count.toLocaleString()} leads · click a lead to see its timeline` : "Loading…"}
            </SheetDescription>
          </SheetHeader>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No leads.</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border">
              {rows.map((l) => (
                <li key={l.id}>
                  <button type="button" onClick={() => setLead(l)} className="flex w-full items-start justify-between gap-3 px-3 py-2 text-left hover:bg-muted/60">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{l.full_name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {[l.company, l.phone ?? l.email].filter(Boolean).join(" · ") || "—"}
                      </p>
                    </div>
                    <div className="shrink-0 text-right text-xs text-muted-foreground">
                      {l.last_call_outcome ? <p>{cap(l.last_call_outcome)}</p> : null}
                      {l.last_called_at ? <p>{new Date(l.last_called_at).toLocaleDateString(undefined, { dateStyle: "medium" })}</p> : null}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {data && rows.length < data.count && limit < 500 ? (
            <Button variant="outline" size="sm" className="mt-3" disabled={isFetching} onClick={() => setLimit((n) => n + FUNNEL_PAGE)}>
              {isFetching ? "Loading…" : `Load more (${(data.count - rows.length).toLocaleString()} left)`}
            </Button>
          ) : null}
        </SheetContent>
      </Sheet>
      <LeadTimelineSheet lead={lead} onClose={() => setLead(null)} />
    </>
  );
}

const LEVELS = ["bg-muted", "bg-primary/25", "bg-primary/50", "bg-primary/75", "bg-primary"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function Heatmap({ days, range }: { days: Record<string, number>; range: AnalyticsRange }) {
  const { weeks, max } = useMemo(() => {
    const recordedDays = Object.keys(days).sort();
    const today = range.allTime ? new Date(`${recordedDays.at(-1) ?? dayKey(new Date())}T00:00:00`) : new Date(`${range.endDay}T00:00:00`);
    const start = new Date(`${range.allTime ? recordedDays[0] ?? dayKey(today) : range.startDay}T00:00:00`);
    const weeks: { date: Date; key: string; n: number }[][] = [];
    const d = new Date(start);
    while (d <= today) {
      const week: { date: Date; key: string; n: number }[] = [];
      for (let i = 0; i < 7 && d <= today; i++) {
        week.push({ date: new Date(d), key: dayKey(d), n: days[dayKey(d)] ?? 0 });
        d.setDate(d.getDate() + 1);
      }
      weeks.push(week);
    }
    return { weeks, max: Math.max(1, ...Object.values(days)) };
  }, [days, range]);

  const level = (n: number) => (n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4)));

  return (
    <div className="w-full overflow-x-auto">
      <div className="flex w-full flex-col gap-1">
        <div className="grid gap-[2px] text-[9px] text-muted-foreground" style={{ gridTemplateColumns: `repeat(${weeks.length}, 18px)` }}>
          {weeks.map((w, i) => (
            <div key={i} className="overflow-hidden">
              {w[0] && w[0].date.getDate() <= 7 ? MONTHS[w[0].date.getMonth()] : ""}
            </div>
          ))}
        </div>
        <div className="grid gap-[2px]" style={{ gridTemplateColumns: `repeat(${weeks.length}, 18px)` }}>
          {weeks.map((w, i) => (
            <div key={i} className="flex flex-col gap-[2px]">
              {w.map((c) => (
                <div key={c.key} className="group relative">
                  <div
                    className={cn(
                      "aspect-square w-full rounded-[2px]",
                      LEVELS[level(c.n)],
                      c.n > 0 && "cursor-pointer ring-primary/60 hover:ring-1",
                    )}
                  />
                  {c.n > 0 && (
                    <div className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-[11px] font-medium text-popover-foreground group-hover:block">
                      {c.n} logged attempt{c.n === 1 ? "" : "s"} · {c.date.toLocaleDateString(undefined, { dateStyle: "medium" })}
                      {c.n > 1 ? " · may include repeat calls to the same lead" : ""}
                    </div>
                  )}
                </div>
              ))}

            </div>
          ))}
        </div>
        <div className="flex items-center justify-end gap-1 pt-1 text-[10px] text-muted-foreground">
          <span className="mr-auto">Logged attempts · {periodAttempts(days, range).toLocaleString()} · {range.label}</span>
          Less
          {LEVELS.map((l) => (
            <div key={l} className={cn("size-[11px] rounded-[2px]", l)} />
          ))}
          More
        </div>
      </div>
    </div>
  );
}

const OUTCOME_PAGE = 50;

function OutcomeLeadsSheet({ outcome, onClose, range }: { outcome: string | null; onClose: () => void; range: AnalyticsRange }) {
  const [limit, setLimit] = useState(OUTCOME_PAGE);
  const [lead, setLead] = useState<TimelineLead | null>(null);
  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["analytics-outcome-leads", outcome, limit, range.start, range.end],
    enabled: Boolean(outcome),
    placeholderData: (prev) => prev,
    queryFn: async () => {
      let q = supabase
        .from("leads")
        .select("id, full_name, email, phone, company, job_title, website, source, status, notes, call_status, last_call_outcome, last_called_at, created_at, assigned_to", { count: "exact" })
        .not("assigned_to", "is", null);
      if (!range.allTime) q = q.gte("last_called_at", range.start).lt("last_called_at", range.end);
      q = outcome === "not called yet" ? q.is("last_call_outcome", null) : q.eq("last_call_outcome", outcome ?? "");
      const { data, error, count } = await q
        .order("last_called_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .range(0, limit - 1);
      if (error) throw error;
      const ids = Array.from(new Set((data ?? []).map((l) => l.assigned_to).filter(Boolean))) as string[];
      const names = new Map<string, string>();
      if (ids.length) {
        const { data: ps } = await supabase.from("profiles").select("id, full_name, email").in("id", ids);
        for (const p of ps ?? []) names.set(p.id, p.full_name ?? p.email);
      }
      return { rows: (data ?? []).map((l) => ({ ...l, caller: l.assigned_to ? names.get(l.assigned_to) ?? null : null })), count: count ?? 0 };
    },
  });
  const rows = data?.rows ?? [];
  return (
    <>
      <Sheet open={Boolean(outcome)} onOpenChange={(o) => { if (!o) { onClose(); setLimit(OUTCOME_PAGE); } }}>
        <SheetContent className="flex flex-col gap-0 overflow-y-auto sm:max-w-lg">
          <SheetHeader className="text-left">
            <SheetTitle>{outcome ? cap(outcome) : ""} leads</SheetTitle>
            <SheetDescription>
              {data ? `${data.count.toLocaleString()} assigned leads · click a lead to see its timeline` : "Loading…"}
            </SheetDescription>
          </SheetHeader>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No leads.</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border">
              {rows.map((l) => (
                <li key={l.id}>
                  <button type="button" onClick={() => setLead(l)} className="flex w-full items-start justify-between gap-3 px-3 py-2 text-left hover:bg-muted/60">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{l.full_name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {[l.company, l.phone ?? l.email].filter(Boolean).join(" · ") || "—"}
                      </p>
                    </div>
                    <div className="shrink-0 text-right text-xs text-muted-foreground">
                      {l.caller ? <p>{l.caller}</p> : null}
                      {l.last_called_at ? <p>{new Date(l.last_called_at).toLocaleDateString(undefined, { dateStyle: "medium" })}</p> : null}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {data && rows.length < data.count ? (
            <Button variant="outline" size="sm" className="mt-3" disabled={isFetching} onClick={() => setLimit((n) => n + OUTCOME_PAGE)}>
              {isFetching ? "Loading…" : `Load more (${(data.count - rows.length).toLocaleString()} left)`}
            </Button>
          ) : null}
        </SheetContent>
      </Sheet>
      <LeadTimelineSheet lead={lead} onClose={() => setLead(null)} />
    </>
  );
}
