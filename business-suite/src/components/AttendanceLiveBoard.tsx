import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Input } from "@/components/ui/input";
import { STATUS_DOT } from "@/components/WorkTimer";
import { supabase } from "@/integrations/supabase/client";
import { formatDuration, formatTime, monthRange, monthKey, type WorkSession } from "@/lib/attendance";
import {
  BREAK_TOTAL_MS,
  isStrikeRule,
  shiftCutoff,
  STATUS_LABEL,
  statusTotals,
  strikeMonth,
  UNAVAILABLE_STRETCH_MS,
  UNAVAILABLE_TOTAL_MS,
  type Period,
  type ViolationRule,
  type WorkStatus,
} from "@/lib/attendance-rules";
import { cn } from "@/lib/utils";

type Member = { id: string; email: string; full_name: string | null };
type BoardStatus = WorkStatus | "logged_out";
type PeriodRow = Period & { session_id: string };

const ORDER: BoardStatus[] = ["unavailable", "break", "available", "logged_out"];
const DOT: Record<BoardStatus, string> = { ...STATUS_DOT, logged_out: "bg-muted-foreground/40" };
const BOARD_LABEL: Record<BoardStatus, string> = { ...STATUS_LABEL, logged_out: "Logged out" };

/** Everyone's attendance right now: one card per approved member. */
export function AttendanceLiveBoard({ members, onOpen }: { members: Member[]; onOpen: (id: string) => void }) {
  const [now, setNow] = useState(() => Date.now());
  const [filter, setFilter] = useState<BoardStatus | "all">("all");
  const [q, setQ] = useState("");

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  const { data } = useQuery({
    queryKey: ["attendance", "live"],
    refetchInterval: 15000,
    queryFn: async () => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const { data: sessions, error } = await supabase
        .from("work_sessions")
        .select("id, user_id, started_at, ended_at, note, edited_by_admin, current_status, status_since, auto_ended")
        .or(`started_at.gte.${today.toISOString()},ended_at.is.null`)
        .order("started_at")
        .limit(2000);
      if (error) throw error;
      const ids = (sessions ?? []).map((s) => s.id);
      const [p, v] = await Promise.all([
        ids.length
          ? supabase.from("work_status_periods").select("id, session_id, status, started_at, ended_at").in("session_id", ids).order("started_at").limit(20000)
          : Promise.resolve({ data: [], error: null }),
        supabase
          .from("attendance_violations")
          .select("user_id, rule, created_at")
          .gte("created_at", monthRange(monthKey(new Date())).start)
          .limit(10000),
      ]);
      if (p.error) throw p.error;
      if (v.error) throw v.error;
      return {
        todayStart: today.getTime(),
        sessions: (sessions ?? []) as WorkSession[],
        periods: (p.data ?? []) as PeriodRow[],
        violations: (v.data ?? []) as { user_id: string; rule: ViolationRule; created_at: string }[],
      };
    },
  });

  const cards = useMemo(() => {
    const periodsBy = new Map<string, Period[]>();
    for (const p of data?.periods ?? []) periodsBy.set(p.session_id, [...(periodsBy.get(p.session_id) ?? []), p]);
    const thisMonth = strikeMonth(now);
    return members.map((m) => {
      const own = (data?.sessions ?? []).filter((s) => s.user_id === m.id);
      const open = own.find((s) => !s.ended_at);
      const today = own.filter((s) => new Date(s.started_at).getTime() >= (data?.todayStart ?? 0) || s === open);
      const totals = { available: 0, break: 0, unavailable: 0 };
      let worked = 0;
      for (const s of today) {
        const cutoff = shiftCutoff(s, now);
        worked += Math.max(0, cutoff - new Date(s.started_at).getTime());
        const t = statusTotals(periodsBy.get(s.id) ?? [], cutoff);
        totals.available += t.available;
        totals.break += t.break;
        totals.unavailable += t.unavailable;
      }
      const status: BoardStatus = open ? ((open.current_status ?? "available") as WorkStatus) : "logged_out";
      const since = open ? new Date(open.status_since ?? open.started_at).getTime() : null;
      const stretch = since ? now - since : 0;
      const lastEnded = today.filter((s) => s.ended_at).map((s) => s.ended_at!).sort().pop() ?? null;
      const mine = (data?.violations ?? []).filter((v) => v.user_id === m.id);
      const violationsToday = mine.filter((v) => new Date(v.created_at).getTime() >= (data?.todayStart ?? 0)).length;
      const strikes = mine.filter((v) => isStrikeRule(v.rule) && strikeMonth(v.created_at) === thisMonth).length;
      const warn =
        (status === "unavailable" && stretch > UNAVAILABLE_STRETCH_MS) ||
        totals.unavailable > UNAVAILABLE_TOTAL_MS ||
        totals.break > BREAK_TOTAL_MS;
      return { member: m, status, since, stretch, worked, totals, lastEnded, startedAt: open?.started_at ?? null, violationsToday, strikes, warn, shiftsToday: today.length };
    });
  }, [data, members, now]);

  const counts = Object.fromEntries(ORDER.map((s) => [s, cards.filter((c) => c.status === s).length])) as Record<BoardStatus, number>;
  const needle = q.trim().toLowerCase();
  const shown = cards
    .filter((c) => filter === "all" || c.status === filter)
    .filter((c) => !needle || `${c.member.full_name ?? ""} ${c.member.email}`.toLowerCase().includes(needle))
    .sort(
      (a, b) =>
        Number(b.warn) - Number(a.warn) ||
        ORDER.indexOf(a.status) - ORDER.indexOf(b.status) ||
        (a.member.full_name || a.member.email).localeCompare(b.member.full_name || b.member.email),
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setFilter("all")}
          className={cn("rounded-md border border-border px-3 py-1.5 text-sm", filter === "all" ? "bg-primary text-primary-foreground" : "bg-card hover:bg-accent")}
        >
          All <span className="tabular-nums">{cards.length}</span>
        </button>
        {(["available", "break", "unavailable", "logged_out"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilter(filter === s ? "all" : s)}
            className={cn(
              "flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm",
              filter === s ? "bg-primary text-primary-foreground" : "bg-card hover:bg-accent",
            )}
          >
            <span className={cn("size-2 rounded-full", DOT[s])} />
            {BOARD_LABEL[s]} <span className="tabular-nums">{counts[s]}</span>
          </button>
        ))}
        <div className="relative ml-auto">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search member" className="h-9 w-56 pl-8" />
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="surface-panel px-4 py-8 text-center text-sm text-muted-foreground">No members match.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {shown.map((c) => {
            const span = Math.max(c.worked, 1);
            return (
              <button
                key={c.member.id}
                type="button"
                onClick={() => onOpen(c.member.id)}
                className={cn(
                  "surface-panel space-y-2.5 p-3.5 text-left transition-colors hover:border-primary/60",
                  c.warn && "border-destructive/60",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{c.member.full_name || c.member.email}</p>
                    <p className="truncate text-xs text-muted-foreground">{c.member.email}</p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-xs font-medium">
                    <span className={cn("size-2 rounded-full", DOT[c.status])} />
                    {BOARD_LABEL[c.status]}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {c.since
                    ? `Since ${formatTime(new Date(c.since).toISOString())} · ${formatDuration(c.stretch)} · shift started ${formatTime(c.startedAt!)}`
                    : c.lastEnded
                      ? `Logged out at ${formatTime(c.lastEnded)}`
                      : "Not logged in today"}
                </p>
                <div>
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                    {(["available", "break", "unavailable"] as const).map((k) => (
                      <div key={k} className={STATUS_DOT[k]} style={{ width: `${(c.totals[k] / span) * 100}%` }} />
                    ))}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
                    <span>Today {formatDuration(c.worked)}</span>
                    <span>A {formatDuration(c.totals.available)}</span>
                    <span className={cn(c.totals.break > BREAK_TOTAL_MS && "font-semibold text-destructive")}>B {formatDuration(c.totals.break)}</span>
                    <span className={cn(c.totals.unavailable > UNAVAILABLE_TOTAL_MS && "font-semibold text-destructive")}>U {formatDuration(c.totals.unavailable)}</span>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className={cn(c.violationsToday > 0 ? "text-destructive" : "text-muted-foreground")}>
                    {c.violationsToday} violation{c.violationsToday === 1 ? "" : "s"} today
                  </span>
                  <span className="text-muted-foreground">
                    {c.strikes} strike{c.strikes === 1 ? "" : "s"} this month
                  </span>
                  {c.warn && <AlertTriangle className="ml-auto size-4 text-destructive" aria-label="Over a limit right now" />}
                </div>
              </button>
            );
          })}
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Updates every 15 seconds. Members over a limit right now are outlined in red and listed first. Click a member for their full snapshot.
      </p>
    </div>
  );
}
