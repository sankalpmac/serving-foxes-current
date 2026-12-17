import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { createFileRoute } from "@tanstack/react-router";
import { AlarmClock, CalendarClock, Download, Flame, RefreshCw, Headphones, Phone, PhoneCall, Star, Target, Trophy, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadCsv, todayStamp } from "@/lib/csv-export";
import { useEffect, useMemo, useState } from "react";

import { AppShell } from "@/components/AppShell";
import { FollowUpLeadsSheet, type FollowUpKind } from "@/components/FollowUpLeadsSheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { canViewTeam } from "@/lib/roles";
import { supabase } from "@/integrations/supabase/client";
import { dailyTargetProgress, targetStreak } from "@/lib/performance";
import { cn } from "@/lib/utils";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { analyticsRange, moveAnalyticsPeriod, periodAttempts, type AnalyticsPeriod } from "@/lib/analytics-period";
import { syncVoisoCallsNow } from "@/lib/voiso-calls.functions";
import { PerformanceRecordsSheet } from "@/components/PerformanceRecordsSheet";
import type { PerformanceRecordKind } from "@/lib/performance-records";
import { ProspectSchedulePanel } from "@/components/ProspectSchedulePanel";
import { WeeklyAchievements } from "@/components/WeeklyAchievements";
import { PerformanceTargetEditor } from "@/components/PerformanceTargetEditor";
import { DailySalesNote } from "@/components/DailySalesNote";
import { DailyMemberPoints } from "@/components/DailyMemberPoints";
import { MemberReminders } from "@/components/MemberReminders";
import { remindersAllowed } from "@/lib/member-reminders";
import { useMemberReminders } from '@/hooks/useMemberReminders';
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { AchievementDay } from "@/lib/weekly-achievements";

export const Route = createFileRoute("/performance")({
  head: () => ({
    meta: [
      { title: "My Performance — Serving Foxes Ops" },
      { name: "description", content: "Your calls, email, WhatsApp and SMS reminders, daily targets and activity history." },
      { property: "og:title", content: "My Performance — Serving Foxes Ops" },
      { property: "og:description", content: "Follow-up reminders, daily targets and activity for each caller." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PerformancePage,
});

type Perf = {
  target: number;
  assigned: number;
  called: number;
  connected: number;
  interested: number;
  callbacks: number;
  followups_due?: number;
  followups_overdue?: number;
  followups_scheduled?: number;
  followups_due_today?: number;
  followups_done?: number;
  followups_done_today?: number;
  to_call: number;
  attempts: number;
  talk_seconds: number;
  outcomes: Record<string, number>;
  days: Record<string, number>;
  interested_days: Record<string, number>;
  connected_days: Record<string, number>;
  voiso_dialed?: number;
  voiso_real?: number;
  voiso_real_talk_seconds?: number;
  real_days?: Record<string, number>;
  dialed_days?: Record<string, number>;
  voiso_synced_at?: string | null;
};

const LEVELS = ["bg-muted text-muted-foreground", "bg-success/15 text-foreground", "bg-success/30 text-foreground", "bg-success/55 text-foreground", "bg-success text-success-foreground"];
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

function exportPerformance(data: Perf, name: string) {
  const now = new Date();
  const rows: Array<Array<string | number>> = [
    ["Member", name],
    ["Exported", now.toLocaleString()],
    [],
    ["Metric", "Value"],
    ["Daily target (interested)", data.target],
    ["Assigned", data.assigned],
    ["To call", data.to_call],
    ["Leads called by this member", data.called],
    ["Connected", data.connected],
    ["Interested", data.interested],
    ["Recorded follow-up actions", data.followups_done ?? 0],
    ["Recorded follow-up actions today", data.followups_done_today ?? 0],
    ["Follow-ups scheduled (today onward)", data.followups_scheduled ?? 0],
    ["Follow-ups due today", data.followups_due_today ?? 0],
    ["Overdue follow-ups", data.followups_overdue ?? 0],
    ["Real calls (answered, 30s+ talk, no IVR)", data.voiso_real ?? 0],
    ["Dialled in Voiso", data.voiso_dialed ?? 0],
    ["Short or IVR calls removed", (data.voiso_dialed ?? 0) - (data.voiso_real ?? 0)],
    ["Real-call talk time (minutes)", Math.round((data.voiso_real_talk_seconds ?? 0) / 60)],
    ["Outcomes logged in CMS", data.attempts],
    ["Talk time (minutes)", Math.round(data.talk_seconds / 60)],
    ["Target streak (days)", targetStreak(data.interested_days, data.target, now)],
    [],
    ["Outcome", "Logged attempts"],
    ...Object.entries(data.outcomes).map(([k, v]) => [k, v]),
    [],
    ["Date", "Real calls", "Dialled in Voiso", "Outcomes logged", "Connected", "Interested", "Target met"],
    ...[...new Set([...Object.keys(data.days), ...Object.keys(data.interested_days), ...Object.keys(data.connected_days), ...Object.keys(data.real_days ?? {}), ...Object.keys(data.dialed_days ?? {})])]
      .sort()
      .reverse()
      .map((d) => {
        const i = data.interested_days[d] ?? 0;
        return [d, data.real_days?.[d] ?? 0, data.dialed_days?.[d] ?? 0, data.days[d] ?? 0, data.connected_days[d] ?? 0, i, i >= data.target ? "Yes" : "No"];
      }),
  ];
  downloadCsv(`performance_${name.replace(/[^a-z0-9]+/gi, "_")}_${todayStamp()}.csv`, rows);
}

function PerformancePage() {
  const { user, role, isAdmin, isManager } = useAuth();
  // HR / Quality manages team results and targets, and may still view her own performance.
  // Admin can also pick their own numbers from the list.
  const viewsTeam = canViewTeam(role);
  const includeSelf = viewsTeam;
  const queryClient = useQueryClient();
  const syncNow = useServerFn(syncVoisoCallsNow);
  const sync = useMutation({
    mutationFn: () => syncNow(),
    onSuccess: (r) => {
      toast.success(`Voiso calls updated — ${r.fetched.toLocaleString()} call records checked`);
      void queryClient.invalidateQueries({ queryKey: ["member-performance"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const [selected, setSelected] = useState<string | null>(null);

  const { data: members = [], isPending: membersPending, error: membersError, refetch: refetchMembers } = useQuery({
    queryKey: ["perf-members", user?.id, includeSelf, isAdmin],
    enabled: viewsTeam && Boolean(user?.id),
    retry: 3,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, email, full_name")
        .eq("status", "approved")
        .order("full_name");
      if (error) throw error;
      const list = (data ?? []).filter((m) => includeSelf || m.id !== user?.id);
      // Put "me" first so it's easy to find; HR opens on their own numbers by default.
      return list
        .map((m) =>
          m.id === user?.id
            ? { ...m, full_name: isAdmin ? `Me (Admin)` : `Me (${m.full_name || m.email})` }
            : m,
        )
        .sort((a, b) => Number(b.id === user?.id) - Number(a.id === user?.id));
    },
  });

  useEffect(() => {
    if (!viewsTeam || selected || !members[0]) return;
    // Admin opens on the first team member; their own entry is still in the list.
    const first = isManager ? (members.find((m) => m.id !== user?.id) ?? members[0]) : members[0];
    setSelected(first.id);
  }, [viewsTeam, members, selected, isManager, user?.id]);

  const target = viewsTeam ? selected : (user?.id ?? null);
  const tz = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";

  const { data, isLoading } = useQuery({
    queryKey: ["member-performance", target, tz],
    enabled: Boolean(target),
    refetchInterval: 10_000,
    queryFn: async () => {
      const { data, error } = await (
        supabase.rpc as unknown as (n: string, a: object) => Promise<{ data: unknown; error: Error | null }>
      )("member_performance", { p_user: target, p_tz: tz });
      if (error) throw error;
      return data as Perf;
    },
  });

  const memberName = viewsTeam
    ? (members.find((m) => m.id === selected)?.full_name || members.find((m) => m.id === selected)?.email || "member")
    : "me";

  const picker = (
    <div className="flex min-w-0 flex-wrap gap-2">
      {isAdmin ? (
        <Button variant="outline" disabled={sync.isPending} onClick={() => sync.mutate()} title="Pull the latest calls from Voiso now">
          <RefreshCw className={cn("size-4", sync.isPending && "animate-spin")} /> {sync.isPending ? "Syncing…" : "Sync Voiso calls"}
        </Button>
      ) : null}
      <PerformanceTargetEditor member={target} />
      <Button variant="outline" disabled={!data} onClick={() => data && exportPerformance(data, memberName)}>
        <Download className="size-4" /> Export CSV
      </Button>
    </div>
  );

  return (
    <AppShell
      title={viewsTeam ? "Member performance" : "My Performance"}
      actions={picker}
    >
      {viewsTeam ? (
        <div className="mb-5 flex min-w-0 flex-wrap items-center gap-3">
          <label htmlFor="performance-member" className="text-sm font-medium">Member</label>
          <Select value={selected ?? ""} onValueChange={setSelected} disabled={membersPending || members.length === 0}>
            <SelectTrigger id="performance-member" aria-label="Performance member" className="w-64 max-w-full">
              <SelectValue placeholder={membersPending ? "Loading members…" : "Choose a member"} />
            </SelectTrigger>
            <SelectContent>
              {members.map((m) => (
                <SelectItem key={m.id} value={m.id}>{m.full_name || m.email}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {membersError ? (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
              Couldn't load member names.
              <Button variant="outline" size="sm" onClick={() => void refetchMembers()}>Retry</Button>
            </div>
          ) : !membersPending && members.length === 0 ? <p className="text-sm text-muted-foreground">No approved members found.</p> : null}
        </div>
      ) : null}
      {!target ? (
        <p className="text-sm text-muted-foreground">Choose a member to see their performance.</p>
      ) : isLoading || !data ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <PerfView key={target} data={data} member={target} tz={tz} onMemberChange={isManager ? setSelected : undefined} />
      )}
    </AppShell>
  );
}

function PerfView({ data, member, tz, onMemberChange }: { data: Perf; member: string; tz: string; onMemberChange?: ((member: string) => void) | undefined }) {
  const { user, role, isManager, isAdmin } = useAuth();
  const privateAccess=remindersAllowed(user?.id,member,isAdmin,role);
  const sharedFollowUps=useMemberReminders(privateAccess?member:'','all');
  const [view,setView]=useState(privateAccess?'reminders':'performance');
  const followups = useQuery({
    queryKey: ["active-followup-summary", member, tz],
    enabled: !privateAccess,
    refetchInterval: 10_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("performance_followup_summary", { p_user: member, p_tz: tz });
      if (error) throw error;
      return data as { active: number; callbacks: number; today: number; upcoming: number; overdue: number; undated: number };
    },
  });
  const followUpCounts=privateAccess?sharedFollowUps.data?.summary:followups.data;
  const followUpError=privateAccess?sharedFollowUps.error:followups.error;
  const [openList, setOpenList] = useState<FollowUpKind | null>(null);
  const [records, setRecords] = useState<{ kind: PerformanceRecordKind; period: boolean; customRange?: ReturnType<typeof analyticsRange>; days?: string[] } | null>(null);
  const [achDay, setAchDay] = useState<string | null>(null);
  const today = dayKey(new Date());
  const todayInterested = data.interested_days[today] ?? 0;
  const progress = dailyTargetProgress(todayInterested, data.target);
  const streak = targetStreak(data.interested_days, data.target, new Date());
  const real = data.voiso_real ?? 0;
  const dialed = data.voiso_dialed ?? 0;
  const bestDay = Math.max(0, ...Object.values(data.interested_days));
  const [period, setPeriod] = useState<AnalyticsPeriod>("month");
  const [anchor, setAnchor] = useState(() => new Date());
  const range = useMemo(() => analyticsRange(period, anchor), [period, anchor]);
  const pReal = periodAttempts(data.real_days ?? {}, range);
  const pDialed = periodAttempts(data.dialed_days ?? {}, range);
  const pLogged = periodAttempts(data.days, range);
  const pConnected = periodAttempts(data.connected_days, range);
  const pInterested = periodAttempts(data.interested_days, range);
  const openDay = (kind: PerformanceRecordKind, date: Date) => setRecords({ kind, period: false, customRange: analyticsRange("day", date) });
  const targetDays = Object.entries(data.interested_days).filter(([d, n]) => n >= data.target && (range.allTime || (d >= range.startDay && d <= range.endDay))).map(([d]) => d);
  const bestDate = Object.entries(data.interested_days).sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]?.[0];

  return (
    <div className="space-y-5">
      <Tabs value={view} onValueChange={setView}><TabsList>{privateAccess?<TabsTrigger value="reminders">Follow-ups</TabsTrigger>:null}<TabsTrigger value="performance">Performance</TabsTrigger></TabsList></Tabs>
      {view==='reminders'&&privateAccess?<><MemberReminders member={member} periodSelect onMemberChange={onMemberChange}/><ProspectSchedulePanel member={member} canOpenLeads /></>:<>
      <WeeklyAchievements member={member} />

      <section>
        <h2 className="mb-2 text-base font-semibold">Follow-ups & callbacks</h2>
        {followUpError ? <div role="alert" className="flex items-center gap-2 text-sm text-destructive">Couldn't load follow-ups.<Button variant="outline" size="sm" onClick={() => void (privateAccess?sharedFollowUps.refetch():followups.refetch())}>Retry</Button></div> : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
            <Tile icon={Users} label="All follow-ups" value={followUpCounts?.active ?? "…"} sub={privateAccess?"All channels":"Interested & Callback"} onClick={() => setOpenList("active")} />
            <Tile icon={PhoneCall} label="Callbacks" value={followUpCounts?.callbacks ?? "…"} onClick={() => setOpenList("callbacks")} />
            <Tile icon={AlarmClock} label="Overdue" value={followUpCounts?.overdue ?? "…"} tone={(followUpCounts?.overdue ?? 0) > 0 ? "danger" : undefined} onClick={() => setOpenList("overdue")} />
            <Tile icon={CalendarClock} label="Due today" value={followUpCounts?.today ?? "…"} onClick={() => setOpenList("today")} />
            <Tile icon={CalendarClock} label="Upcoming" value={followUpCounts?.upcoming ?? "…"} onClick={() => setOpenList("upcoming")} />
            <Tile icon={CalendarClock} label="No date set" value={followUpCounts?.undated ?? "…"} onClick={() => setOpenList("undated")} />
          </div>
        )}
      </section>
      <section className="achievement-band border border-primary bg-primary p-5 text-primary-foreground">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <Target className="size-4" /> Interested
          </p>
          <Button variant="secondary" size="sm" onClick={() => openDay("interested", new Date())}>Today's prospects</Button>
        </div>
        <div
          className="achievement-track mt-4 h-3 w-full overflow-hidden rounded-full"
          role="progressbar"
          aria-label="Interested today"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress.percent)}
          aria-valuetext={progress.met ? "Target reached" : "In progress"}
        >
          <div
            className="achievement-fill h-full rounded-full transition-all motion-reduce:transition-none"
            style={{ width: `${progress.percent}%` }}
          />
        </div>
      </section>


      <FollowUpLeadsSheet
        key={`${member}-${openList}`}
        member={member}
        tz={tz}
        kind={openList}
        onClose={() => setOpenList(null)}
        canOpenLeads={isManager || member === user?.id}
      />
      {records && <PerformanceRecordsSheet key={`${member}-${JSON.stringify(records)}-${range.start}-${range.end}`} member={member} kind={records.kind} range={records.customRange ?? (records.period ? range : undefined)} days={records.days} tz={tz} canOpenLeads={isManager || member === user?.id} onClose={() => setRecords(null)} />}
      <ProspectSchedulePanel member={member} canOpenLeads={isManager || member === user?.id} />

      <PerfDropdown title={`Activity for ${range.label}`}>
        <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <ToggleGroup type="single" variant="default" size="sm" className="w-fit shrink-0 gap-0.5 rounded-md border border-border bg-secondary p-0.5 [&>button]:h-7 [&>button]:rounded-sm [&>button]:px-3 [&>button]:text-xs [&>button]:text-muted-foreground [&>button]:data-[state=on]:bg-card [&>button]:data-[state=on]:text-primary [&>button]:data-[state=on]:font-semibold" aria-label="Performance period" value={period} onValueChange={(v) => { if (v === "day" || v === "week" || v === "month" || v === "all") setPeriod(v); }}>
              <ToggleGroupItem value="day">Day</ToggleGroupItem>
              <ToggleGroupItem value="week">Week</ToggleGroupItem>
              <ToggleGroupItem value="month">Month</ToggleGroupItem>
              <ToggleGroupItem value="all">All time</ToggleGroupItem>
            </ToggleGroup>
            {!range.allTime && (
              <div className="flex min-w-0 items-center gap-1">
                <div className="flex items-center gap-0.5 rounded-md border border-border bg-card">
                  <Button variant="ghost" size="icon" className="size-8" aria-label="Previous period" onClick={() => setAnchor(moveAnalyticsPeriod(period, anchor, -1))}><ChevronLeft className="size-4" /></Button>
                  <span className="w-36 truncate text-center text-xs font-medium">{range.label}</span>
                  <Button variant="ghost" size="icon" className="size-8" aria-label="Next period" onClick={() => setAnchor(moveAnalyticsPeriod(period, anchor, 1))}><ChevronRight className="size-4" /></Button>
                </div>
                <Input type="date" aria-label="Choose date" title="Choose date" className="h-8 w-8 shrink-0 border-0 bg-transparent px-1 text-transparent [&::-webkit-datetime-edit]:hidden" value={dayKey(anchor)} onChange={(e) => { if (e.target.value) setAnchor(new Date(`${e.target.value}T12:00:00`)); }} />
                <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => setAnchor(new Date())}>Today</Button>
              </div>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Tile icon={Headphones} label="Real calls" value={pReal} sub={`of ${pDialed} dialled`} onClick={() => setRecords({ kind: "real", period: true })} />
          <Tile icon={PhoneCall} label="Outcomes logged" value={pLogged} onClick={() => setRecords({ kind: "logged", period: true })} />
          <Tile icon={PhoneCall} label="Connected" value={pConnected} sub={`${pct(pConnected, pLogged)}% of logged`} onClick={() => setRecords({ kind: "connected", period: true })} />
          <Tile icon={Star} label="Interested" value={pInterested} sub={`${pct(pInterested, pConnected)}% of connected`} onClick={() => setRecords({ kind: "interested", period: true })} />
          <Tile icon={Target} label="Days target met" value={targetDays.length} sub={`target ${data.target}/day`} onClick={() => setRecords({ kind: "interested", period: true, days: targetDays })} />
        </div>
        </div>
      </PerfDropdown>
      <PerfDropdown title="Overall activity">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile
          icon={Headphones}
          label="Real calls"
          value={real}
          sub={`of ${dialed} dialled · ${dialed - real} short/IVR removed`}
          onClick={() => setRecords({ kind: "real", period: false })}
        />
        <Tile icon={Users} label="Assigned" value={data.assigned} onClick={() => setRecords({ kind: "assigned", period: false })} />
        <Tile icon={Phone} label="To call" value={data.to_call} onClick={() => setRecords({ kind: "to_call", period: false })} />
        <Tile icon={PhoneCall} label="Called leads" value={data.called} sub="Recorded calls by this member" onClick={() => setRecords({ kind: "called", period: false })} />
        <Tile icon={PhoneCall} label="Connected" value={data.connected} sub={`${pct(data.connected, data.called)}% of called`} onClick={() => setRecords({ kind: "connected", period: false })} />
        <Tile icon={Star} label="Interested" value={data.interested} sub={`${pct(data.interested, data.connected)}% of connected`} onClick={() => setRecords({ kind: "interested", period: false })} />
        <Tile icon={Flame} label="Target streak" value={`${streak}d`} sub="days in a row hit" onClick={() => setRecords({ kind: "interested", period: false, customRange: analyticsRange("all", new Date()), days: Object.entries(data.interested_days).filter(([, n]) => n >= data.target).map(([d]) => d).sort().reverse().slice(0, streak) })} />
        <Tile icon={Trophy} label="Best day" value={bestDay} sub="interested in a day" onClick={() => bestDate ? openDay("interested", new Date(`${bestDate}T12:00:00`)) : setRecords({ kind: "interested", period: false, customRange: analyticsRange("all", new Date()), days: [] })} />
      </div>
      </PerfDropdown>

      <PerfDropdown title="Real call activity">
        <MonthlyCallActivity days={data.real_days ?? {}} dialedDays={data.dialed_days ?? {}} onDay={d => openDay("real", d)} />
      </PerfDropdown>
      <PerfDropdown title="Routine achievements">
        <TargetHistory days={data.interested_days} target={data.target} onDay={d => setAchDay(dayKey(d))} />
      </PerfDropdown>
      {achDay ? (
        <DayAchievementDialog
          member={member}
          day={achDay}
          interested={data.interested_days[achDay] ?? 0}
          onClose={() => setAchDay(null)}
          onOpenProspects={() => { const d = new Date(`${achDay}T12:00:00`); setAchDay(null); openDay("interested", d); }}
        />
      ) : null}
      <PerfDropdown title="Serving Foxes’ reaction">
        <DailyMemberPoints key={`points-${member}`} member={member} hideHeading />
      </PerfDropdown>
      <DailySalesNote />
      </>}
    </div>
  );
}

function PerfDropdown({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group border-y border-border py-4">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-base font-semibold [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none group-open:rotate-90" aria-hidden="true" />
      </summary>
      <div className="mt-4">{children}</div>
    </details>
  );
}

function Tile({
  icon: Icon,
  label,
  value,
  sub,
  onClick,
  tone,
}: {
  icon: typeof Users;
  label: string;
  value: number | string;
  sub?: string;
  onClick?: () => void;
  tone?: "danger" | undefined;
}) {
  const colorTone = tone === "danger" ? "danger" : /Interested|Target|Best|Days target/.test(label) ? "green" : /Connected|Upcoming/.test(label) ? "cyan" : /Callback|Due today|Outcomes/.test(label) ? "pink" : /No date/.test(label) ? "warning" : "blue";
  const body = (
    <>
      <p className="flex items-center gap-2 text-xs font-medium text-foreground">
        <Icon className="metric-icon" /> {label}
      </p>
      <p className="metric-value mt-3 font-display text-2xl font-semibold tabular-nums">{typeof value === 'number' ? value.toLocaleString() : value}</p>
      {sub ? <p className="mt-1 text-[11px] text-muted-foreground">{sub}</p> : null}
    </>
  );
  if (!onClick) return <div className="dashboard-metric p-3" data-tone={colorTone}>{body}</div>;
  return (
    <Button
      variant="ghost"
      type="button"
      onClick={onClick}
      data-tone={colorTone}
      className="dashboard-metric h-auto min-h-32 flex-col items-stretch justify-start gap-0 whitespace-normal p-3 text-left transition-colors motion-reduce:transition-none"
    >
      {body}
    </Button>
  );
}

function TargetHistory({ days, target, onDay }: { days: Record<string, number>; target: number; onDay: (date: Date) => void }) {
  const rows = useMemo(() => {
    const out: { key: string; date: Date; n: number }[] = [];
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    for (let i = 0; i < 30; i++) {
      out.push({ key: dayKey(d), date: new Date(d), n: days[dayKey(d)] ?? 0 });
      d.setDate(d.getDate() - 1);
    }
    return out;
  }, [days]);
  const max = Math.max(target, ...rows.map((r) => r.n), 1);

  return (
    <div>
      <p className="mb-3 text-xs text-muted-foreground">
        Last 30 days · dashed line = daily target · select a day to see its numbers
      </p>
      <div className="relative flex h-40 items-end gap-[3px]">
        <div
          className="pointer-events-none absolute inset-x-0 border-t border-dashed border-primary"
          style={{ bottom: `${(target / max) * 100}%` }}
        />
        {[...rows].reverse().map((r) => (
          <Button variant="ghost" aria-label={`Show numbers for ${r.key}`} onClick={() => onDay(r.date)} key={r.key} className="group relative flex h-full min-w-0 flex-1 items-end rounded-none p-0">
            <div
              className={cn("w-full rounded-t-sm", r.n >= target ? "bg-chart-5" : r.n > 0 ? "bg-chart-5/40" : "bg-muted")}
              style={{ height: r.n ? `${(r.n / max) * 100}%` : "3px" }}
            />
          </Button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
        <span>{rows[29]?.date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
        <span>Today</span>
      </div>
    </div>
  );
}

function DayAchievementDialog({ member, day, interested, onClose, onOpenProspects }: { member: string; day: string; interested: number; onClose: () => void; onOpenProspects: () => void }) {
  const results = useQuery({
    queryKey: ["day-achievement", member, day],
    queryFn: async () => {
      const r = await supabase.rpc("weekly_achievements", { p_user: member, p_from: day, p_to: day });
      if (r.error) throw r.error;
      return (r.data as unknown as AchievementDay[])[0];
    },
  });
  const rows = [
    { label: "Interested", value: interested, cls: "bg-chart-5/15" },
    { label: "Confirmed", value: results.data?.confirmed ?? 0, cls: "bg-success/15" },
    { label: "Onboarded", value: results.data?.onboarding ?? 0, cls: "bg-primary/15" },
  ];
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { dateStyle: "full" })}</DialogTitle>
        </DialogHeader>
        <div className="space-y-2">
          {rows.map((r) => (
            <div key={r.label} className={cn("flex items-center justify-between rounded-md px-3 py-2", r.cls)}>
              <span className="text-sm font-medium">{r.label}</span>
              <span className="text-lg font-semibold tabular-nums">{r.value}</span>
            </div>
          ))}
        </div>
        <Button variant="outline" onClick={onOpenProspects}>View interested prospects</Button>
      </DialogContent>
    </Dialog>
  );
}

function MonthlyCallActivity({days,dialedDays,onDay}:{days:Record<string,number>;dialedDays:Record<string,number>;onDay:(date:Date)=>void}) {
  const [month,setMonth]=useState(()=>new Date());
  const range=analyticsRange('month',month);
  const max=Math.max(1,...Object.entries(days).filter(([day])=>day>=range.startDay&&day<=range.endDay).map(([,n])=>n));
  const offset=(new Date(month.getFullYear(),month.getMonth(),1).getDay()+6)%7;
  return <div>
    <div className="mb-3 flex flex-wrap items-center justify-end gap-2"><div className="flex items-center gap-1"><Button variant="outline" size="icon" aria-label="Previous call month" onClick={()=>setMonth(moveAnalyticsPeriod('month',month,-1))}><ChevronLeft/></Button><span className="w-36 text-center text-sm font-medium">{range.label}</span><Button variant="outline" size="icon" aria-label="Next call month" onClick={()=>setMonth(moveAnalyticsPeriod('month',month,1))}><ChevronRight/></Button></div></div>
    <p className="mb-3 text-xs text-muted-foreground">{periodAttempts(days,range)} real calls · {periodAttempts(dialedDays,range)} dialled</p>
    <div className="grid grid-cols-7 gap-2">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=><span key={day} className="text-center text-xs text-muted-foreground">{day}</span>)}{Array.from({length:offset},(_,i)=><div key={`blank-${i}`}/>)}{Array.from({length:range.days},(_,i)=>{const date=new Date(month.getFullYear(),month.getMonth(),i+1);const key=dayKey(date);const n=days[key]??0;const level=n===0?0:Math.min(4,Math.ceil(n/max*4));return <Button variant="ghost" key={key} aria-label={`Real calls on ${key}: ${n}`} onClick={()=>onDay(date)} className={cn('h-16 min-w-0 flex-col gap-1 rounded-md border border-border px-1 sm:h-20',LEVELS[level])}><span className="text-xs">{i+1}</span><span className="text-sm font-semibold">{n}</span></Button>;})}</div>
  </div>;
}
