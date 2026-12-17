import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronLeft, ChevronRight, Pencil } from "lucide-react";
import { useEffect, useState } from "react";

import { VIOLATION_COLUMNS, type AttendanceViolation } from "@/components/AttendanceAlerts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { STATUS_DOT } from "@/components/WorkTimer";
import { supabase } from "@/integrations/supabase/client";
import { dayKey, formatDay, formatDuration, formatTime, monthKey, monthRange, type WorkSession } from "@/lib/attendance";
import {
  AVAILABLE_MIN_MS,
  isStrikeRule,
  periodMs,
  RULE_LABEL,
  SHIFT_MS,
  shiftCutoff,
  STATUS_LABEL,
  statusTotals,
  strikeMonth,
  type Period,
} from "@/lib/attendance-rules";
import { cn } from "@/lib/utils";

const SESSION_COLS = "id, user_id, started_at, ended_at, note, edited_by_admin, current_status, status_since, auto_ended";

/** One person's attendance by month and by shift. Used by My Attendance and the admin member snapshot. */
type PeriodRow = Period & { session_id: string };

function whoWasTold(v: AttendanceViolation) {
  if (v.notify_member) return v.member_emailed_at ? "Emailed to you" : "Email to you pending";
  if (v.notify_staff) return "Warning to HR & Admin";
  return "";
}

export function MemberAttendance({ userId, onEditShift, correctionBlockedReason }: { userId: string; onEditShift?: (s: WorkSession) => void; correctionBlockedReason?: string }) {
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [openShift, setOpenShift] = useState<string | null>(null);
  const [tab, setTab] = useState<"shifts" | "violations">("shifts");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const { data, isLoading } = useQuery({
    queryKey: ["attendance", "mine", userId, month],
        refetchInterval: 30000,
    queryFn: async () => {
      const { start, end } = monthRange(month);
      const { data: sessions, error } = await supabase
        .from("work_sessions")
        .select(SESSION_COLS)
        .eq("user_id", userId)
        .gte("started_at", start)
        .lt("started_at", end)
        .order("started_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      const ids = (sessions ?? []).map((s) => s.id);
      if (!ids.length) return { sessions: [] as WorkSession[], periods: [] as PeriodRow[], violations: [] as AttendanceViolation[] };
      const [p, v] = await Promise.all([
        supabase
          .from("work_status_periods")
          .select("id, session_id, status, started_at, ended_at")
          .eq("user_id", userId)
          .in("session_id", ids)
          .order("started_at")
          .limit(10000),
        supabase
          .from("attendance_violations")
          .select(`${VIOLATION_COLUMNS}, session_id`)
          .eq("user_id", userId)
          .in("session_id", ids)
          .order("created_at", { ascending: false })
          .limit(2000),
      ]);
      if (p.error) throw p.error;
      if (v.error) throw v.error;
      return {
        sessions: sessions as WorkSession[],
        periods: (p.data ?? []) as PeriodRow[],
        violations: (v.data ?? []) as (AttendanceViolation & { session_id: string })[],
      };
    },
  });

  const sessions = data?.sessions ?? [];
  const periodsBy = new Map<string, Period[]>();
  for (const p of data?.periods ?? []) periodsBy.set(p.session_id, [...(periodsBy.get(p.session_id) ?? []), p]);
  const violations = (data?.violations ?? []) as (AttendanceViolation & { session_id: string })[];
  const violationsBy = new Map<string, typeof violations>();
  for (const v of violations) violationsBy.set(v.session_id, [...(violationsBy.get(v.session_id) ?? []), v]);

  const totalsOf = (s: WorkSession) => statusTotals(periodsBy.get(s.id) ?? [], shiftCutoff(s, now));
  const shiftLength = (s: WorkSession) => Math.max(0, shiftCutoff(s, now) - new Date(s.started_at).getTime());
  const month_ = sessions.reduce(
    (acc, s) => {
      const t = totalsOf(s);
      return {
        total: acc.total + shiftLength(s),
        available: acc.available + t.available,
        break: acc.break + t.break,
        unavailable: acc.unavailable + t.unavailable,
      };
    },
    { total: 0, available: 0, break: 0, unavailable: 0 },
  );
  const days = new Set(sessions.map((s) => dayKey(s.started_at))).size;
  const strikes = violations.filter((v) => isStrikeRule(v.rule) && strikeMonth(v.created_at) === month).length;

  const shiftBy = (delta: number) => {
    const [y = 0, m = 1] = month.split("-").map(Number);
    setMonth(monthKey(new Date(y, m - 1 + delta, 1)));
  };
  const isCurrentMonth = month === monthKey(new Date());
  const [yy = 0, mm = 1] = month.split("-").map(Number);
  const monthLabel = new Date(yy, mm - 1, 1).toLocaleDateString([], { month: "long", year: "numeric" });

  return (
    <Tabs value={tab} onValueChange={(v) => setTab(v as "shifts" | "violations")} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList>
          <TabsTrigger value="shifts">Shifts ({sessions.length})</TabsTrigger>
          <TabsTrigger value="violations">Violations ({violations.length})</TabsTrigger>
        </TabsList>
        <div className="flex flex-wrap items-center gap-2">
          {!isCurrentMonth && (
            <Button size="sm" variant="ghost" onClick={() => setMonth(monthKey(new Date()))}>
              This month
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => shiftBy(-1)} aria-label="Previous month">
            <ChevronLeft className="size-4" />
          </Button>
          <Input
            type="month"
            value={month}
            max={monthKey(new Date())}
            onChange={(e) => e.target.value && setMonth(e.target.value)}
            className="h-9 w-44"
            aria-label="Month"
          />
          <Button size="sm" variant="outline" onClick={() => shiftBy(1)} disabled={isCurrentMonth} aria-label="Next month">
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        {[
          ["Shifts", String(sessions.length)],
          ["Days worked", String(days)],
          ["Total hours", formatDuration(month_.total)],
          ["Available", formatDuration(month_.available)],
          ["Break", formatDuration(month_.break)],
          ["Unavailable", formatDuration(month_.unavailable)],
          ["Violations", String(violations.length)],
          ["Strikes this month", String(strikes)],
        ].map(([label, value]) => (
          <div key={label} className="surface-panel px-4 py-3">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="text-xl font-semibold tabular-nums">{value}</p>
          </div>
        ))}
      </div>

      <TabsContent value="shifts" className="mt-0">
        <div className="surface-panel overflow-hidden">
          <div className="border-b border-border px-4 py-3">
            <p className="text-sm font-semibold">Shifts · {monthLabel}</p>
            <p className="text-xs text-muted-foreground">
              Each shift is 9 hours. Aim for at least 7.5 hours Available, no more than 60 minutes Break, and no more than 5 minutes
              Unavailable in one go (20 minutes in total). Click a shift to see every status change.
            </p>
          </div>
          {isLoading ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">Loading…</p>
          ) : sessions.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">No shifts in this month.</p>
          ) : (
            <div className="divide-y divide-border">
              {sessions.map((s) => {
                const t = totalsOf(s);
                const list = periodsBy.get(s.id) ?? [];
                const vs = violationsBy.get(s.id) ?? [];
                const expanded = openShift === s.id;
                const running = !s.ended_at;
                const availPct = Math.min(100, (t.available / AVAILABLE_MIN_MS) * 100);
                return (
                  <div key={s.id}>
                    <button
                      type="button"
                      onClick={() => setOpenShift(expanded ? null : s.id)}
                      className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left text-sm hover:bg-accent/50"
                    >
                      <div className="w-32">
                        <p className="font-medium">{formatDay(dayKey(s.started_at))}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatTime(s.started_at)} – {s.ended_at ? formatTime(s.ended_at) : running ? "now" : "9h mark"}
                        </p>
                      </div>
                      <span className="w-20 tabular-nums">{formatDuration(shiftLength(s))}</span>
                      <div className="flex min-w-60 flex-1 flex-wrap items-center gap-3 text-xs">
                        {(["available", "break", "unavailable"] as const).map((k) => (
                          <span key={k} className="flex items-center gap-1.5">
                            <span className={cn("size-2 rounded-full", STATUS_DOT[k])} />
                            {STATUS_LABEL[k]} <span className="tabular-nums">{formatDuration(t[k])}</span>
                          </span>
                        ))}
                      </div>
                      <div className="w-36">
                        <div className="h-1.5 w-full rounded-full bg-muted">
                          <div
                            className={cn("h-full rounded-full", availPct >= 100 ? "bg-success" : "bg-primary")}
                            style={{ width: `${availPct}%` }}
                          />
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {formatDuration(t.available)} of 7h 30m Available
                        </p>
                      </div>
                      {running ? (
                        <Badge variant="outline" className="border-success/50">In progress</Badge>
                      ) : s.auto_ended ? (
                        <Badge variant="secondary">Auto log out</Badge>
                      ) : null}
                      {vs.length > 0 ? (
                        <Badge variant="destructive">{vs.length} {vs.length === 1 ? "violation" : "violations"}</Badge>
                      ) : (
                        <Badge variant="outline">No violations</Badge>
                      )}
                      <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", expanded && "rotate-180")} />
                    </button>
                    {expanded && (
                      <div className="space-y-3 border-t border-border bg-muted/30 px-4 py-3">
                        <ShiftBar shift={s} periods={list} now={now} />
                        {list.length === 0 ? (
                          <p className="text-xs text-muted-foreground">No status changes recorded for this shift.</p>
                        ) : (
                          <div className="divide-y divide-border rounded-md border border-border bg-card">
                            {list.map((p) => (
                              <div key={p.id} className="flex items-center gap-3 px-3 py-1.5 text-xs">
                                <span className="flex w-28 items-center gap-1.5 font-medium">
                                  <span className={cn("size-2 rounded-full", STATUS_DOT[p.status])} />
                                  {STATUS_LABEL[p.status]}
                                </span>
                                <span className="w-32 tabular-nums text-muted-foreground">
                                  {formatTime(p.started_at)} – {p.ended_at ? formatTime(p.ended_at) : running ? "now" : "end"}
                                </span>
                                <span className="tabular-nums">{formatDuration(periodMs(p, shiftCutoff(s, now)))}</span>
                              </div>
                            ))}
                          </div>
                        )}
                        {vs.length > 0 && (
                          <div className="space-y-1">
                            <p className="text-xs font-semibold">Violations in this shift</p>
                            {vs.map((v) => (
                              <ViolationLine key={v.id} v={v} />
                            ))}
                          </div>
                        )}
                        {s.note && <p className="text-xs text-muted-foreground">Note: {s.note}</p>}
                        {s.edited_by_admin && <p className="text-xs text-muted-foreground">This shift was corrected by management.</p>}
                        {(onEditShift || correctionBlockedReason) && (
                          <span className="inline-block" title={correctionBlockedReason}>
                            <Button size="sm" variant="outline" disabled={Boolean(correctionBlockedReason)} onClick={() => { if (!correctionBlockedReason) onEditShift?.(s); }}>
                              <Pencil className="size-3.5" /> Correct this shift
                            </Button>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </TabsContent>

      <TabsContent value="violations" className="mt-0">
        <div className="surface-panel overflow-hidden">
          <div className="border-b border-border px-4 py-3">
            <p className="text-sm font-semibold">Violations · {monthLabel}</p>
            <p className="text-xs text-muted-foreground">
              Unavailable and Break violations are strikes, which reset every month. Strikes 1 and 2 warn HR / Quality and Admin;
              from strike 3 you are emailed. Under 7.5 hours Available emails you straight away.
            </p>
          </div>
          {isLoading ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">Loading…</p>
          ) : violations.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">No violations in {monthLabel}.</p>
          ) : (
            <div className="divide-y divide-border px-4 py-1">
              {violations.map((v) => (
                <ViolationLine key={v.id} v={v} withDate />
              ))}
            </div>
          )}
        </div>
      </TabsContent>
    </Tabs>
  );
}

function ViolationLine({ v, withDate }: { v: AttendanceViolation; withDate?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-3 py-1.5 text-sm">
      {withDate && (
        <span className="w-36 text-xs text-muted-foreground">
          {new Date(v.created_at).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
        </span>
      )}
      <span className="min-w-56 flex-1">
        {RULE_LABEL[v.rule]} · {v.minutes} min
      </span>
      {v.strike_number ? <Badge variant="outline">Strike {v.strike_number}</Badge> : null}
      <span className="text-xs text-muted-foreground">{whoWasTold(v)}</span>
    </div>
  );
}

/** The 9-hour shift as a strip coloured by status. */
function ShiftBar({ shift, periods, now }: { shift: WorkSession; periods: Period[]; now: number }) {
  const start = new Date(shift.started_at).getTime();
  const cutoff = shiftCutoff(shift, now);
  return (
    <div>
      <div className="relative h-3 w-full overflow-hidden rounded-full bg-muted">
        {periods.map((p) => {
          const left = ((new Date(p.started_at).getTime() - start) / SHIFT_MS) * 100;
          const width = (periodMs(p, cutoff) / SHIFT_MS) * 100;
          return (
            <div
              key={p.id}
              className={cn("absolute top-0 h-full", STATUS_DOT[p.status])}
              style={{ left: `${Math.max(0, left)}%`, width: `${Math.max(width, 0.3)}%` }}
              title={`${STATUS_LABEL[p.status]} ${formatTime(p.started_at)}`}
            />
          );
        })}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
        <span>{formatTime(shift.started_at)}</span>
        <span>{formatTime(new Date(start + SHIFT_MS).toISOString())} (9h)</span>
      </div>
    </div>
  );
}
