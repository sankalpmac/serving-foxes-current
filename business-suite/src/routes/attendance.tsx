import { safeCell } from "@/lib/csv-export";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, Download, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { AttendanceLiveBoard } from "@/components/AttendanceLiveBoard";
import { MemberAttendance } from "@/components/MemberAttendance";
import { HolidaysLeaves } from "@/components/HolidaysLeaves";
import { emailStatus, VIOLATION_COLUMNS, type AttendanceViolation } from "@/components/AttendanceAlerts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { STATUS_DOT } from "@/components/WorkTimer";
import { supabase } from "@/integrations/supabase/client";
import {
  dayKey,
  formatDuration,
  formatTime,
  LONG_SESSION_MS,
  sessionMs,
  type WorkSession,
} from "@/lib/attendance";
import { RULE_LABEL, shiftCutoff, STATUS_LABEL, statusTotals, type Period, type WorkStatus } from "@/lib/attendance-rules";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { canEditMemberAttendance } from "@/lib/roles";

const SESSION_COLS = "id, user_id, started_at, ended_at, note, edited_by_admin, current_status, status_since, auto_ended";

export const Route = createFileRoute("/attendance")({
  head: () => ({
    meta: [
      { title: "Attendance — Serving Foxes Ops" },
      { name: "description", content: "Track team work hours, shifts, start and end times by day." },
      { property: "og:title", content: "Attendance — Serving Foxes Ops" },
      { property: "og:description", content: "Team work hours and shifts by day." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AttendancePage,
});

type Member = { id: string; email: string; full_name: string | null };
type SortKey = "hours" | "violations" | "unavailable" | "break" | "name";

function toInputDate(d: Date) {
  return dayKey(d.toISOString());
}
function toLocalInput(iso: string) {
  const d = new Date(iso);
  return `${dayKey(iso)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function AttendancePage() {
  const queryClient = useQueryClient();
  const { role, user } = useAuth();
  const canEditMember = (memberId: string | undefined) => canEditMemberAttendance(role, user?.id, memberId);
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return toInputDate(d);
  });
  const [to, setTo] = useState(() => toInputDate(new Date()));
  const [memberFilter, setMemberFilter] = useState("all");
  const [editing, setEditing] = useState<WorkSession | null>(null);
  const [tab, setTab] = useState("live");
  const [snapshotMember, setSnapshotMember] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortKey>("hours");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const { data: members = [], isError: membersError, isPending: membersPending, refetch: refetchMembers } = useQuery({
    queryKey: ["attendance", "members"],
    retry: 4,
    retryDelay: (n) => Math.min(1000 * 2 ** n, 8000),
    queryFn: async () => {
      const [{ data, error }, admins] = await Promise.all([
        supabase.from("profiles").select("id, email, full_name").eq("status", "approved").order("email"),
        supabase.from("user_roles").select("user_id").eq("role", "admin"),
      ]);
      if (error) throw error;
      if (admins.error) throw admins.error;
      // Admins never clock in, so they are left out of Attendance.
      const adminIds = new Set((admins.data ?? []).map((r) => r.user_id));
      return (data as Member[]).filter((m) => !adminIds.has(m.id));
    },
  });

  const rangeIso = () => {
    const start = new Date(`${from}T00:00:00`);
    const end = new Date(`${to}T00:00:00`);
    end.setDate(end.getDate() + 1);
    return { start: start.toISOString(), end: end.toISOString() };
  };

  const { data: sessions = [], isLoading } = useQuery({
    queryKey: ["attendance", "sessions", from, to],
    refetchInterval: 10000,
    queryFn: async () => {
      const { start, end } = rangeIso();
      const { data, error } = await supabase
        .from("work_sessions")
        .select(SESSION_COLS)
        .gte("started_at", start)
        .lt("started_at", end)
        .order("started_at", { ascending: true })
        .limit(5000);
      if (error) throw error;
      return data as WorkSession[];
    },
  });

  const { data: periodsBySession = new Map<string, Period[]>() } = useQuery({
    queryKey: ["attendance", "periods", from, to],
    refetchInterval: 10000,
    queryFn: async () => {
      const { start, end } = rangeIso();
      const { data, error } = await supabase
        .from("work_status_periods")
        .select("id, session_id, status, started_at, ended_at")
        .gte("started_at", start)
        .lt("started_at", new Date(new Date(end).getTime() + 10 * 3600000).toISOString())
        .order("started_at")
        .limit(20000);
      if (error) throw error;
      const map = new Map<string, Period[]>();
      for (const p of data ?? []) map.set(p.session_id, [...(map.get(p.session_id) ?? []), p as Period]);
      return map;
    },
  });

  const { data: violations = [] } = useQuery({
    queryKey: ["attendance", "violations", from, to],
    refetchInterval: 30000,
    queryFn: async () => {
      const { start, end } = rangeIso();
      const { data, error } = await supabase
        .from("attendance_violations")
        .select(VIOLATION_COLUMNS)
        .gte("created_at", start)
        .lt("created_at", end)
        .order("created_at", { ascending: false })
        .limit(2000);
      if (error) throw error;
      return data as AttendanceViolation[];
    },
  });

  const { data: openNow = [] } = useQuery({
    queryKey: ["attendance", "open"],
    refetchInterval: 10000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("work_sessions")
        .select(SESSION_COLS)
        .is("ended_at", null);
      if (error) throw error;
      return data as WorkSession[];
    },
  });

  const memberName = (id: string) => {
    const m = members.find((x) => x.id === id);
    return m?.full_name || m?.email || "Unknown member";
  };

  // Only approved (active) members appear anywhere on this page.
  const activeIds = new Set(members.map((m) => m.id));
  const filtered = sessions.filter((s) => activeIds.has(s.user_id) && (memberFilter === "all" || s.user_id === memberFilter));
  const filteredViolations = violations.filter((v) => activeIds.has(v.user_id) && (memberFilter === "all" || v.user_id === memberFilter));
  const shiftTotals = (s: WorkSession) => statusTotals(periodsBySession.get(s.id) ?? [], shiftCutoff(s, now));
  const rangeTotals = filtered.reduce(
    (acc, s) => {
      const t = shiftTotals(s);
      return { available: acc.available + t.available, break: acc.break + t.break, unavailable: acc.unavailable + t.unavailable };
    },
    { available: 0, break: 0, unavailable: 0 },
  );

  const totalMs = filtered.reduce((sum, s) => sum + sessionMs(s, now), 0);
  const dayCount = new Set(filtered.map((s) => `${s.user_id}|${dayKey(s.started_at)}`)).size;
  const longOpen = openNow.filter((s) => activeIds.has(s.user_id) && sessionMs(s, now) > LONG_SESSION_MS);

  const summary = members
    .filter((m) => memberFilter === "all" || m.id === memberFilter)
    .map((m) => {
      const own = filtered.filter((s) => s.user_id === m.id);
      const ms = own.reduce((sum, s) => sum + sessionMs(s, now), 0);
      const days = new Set(own.map((s) => dayKey(s.started_at))).size;
      const totals = own.reduce(
        (acc, s) => {
          const t = shiftTotals(s);
          return { available: acc.available + t.available, break: acc.break + t.break, unavailable: acc.unavailable + t.unavailable };
        },
        { available: 0, break: 0, unavailable: 0 },
      );
      return {
        member: m,
        ms,
        days,
        shifts: own.length,
        totals,
        violationCount: filteredViolations.filter((v) => v.user_id === m.id).length,
        open: openNow.find((s) => s.user_id === m.id),
      };
    })
    .sort((a, b) => {
      if (sortBy === "name") return (a.member.full_name || a.member.email).localeCompare(b.member.full_name || b.member.email);
      if (sortBy === "violations") return b.violationCount - a.violationCount || b.ms - a.ms;
      if (sortBy === "unavailable") return b.totals.unavailable - a.totals.unavailable;
      if (sortBy === "break") return b.totals.break - a.totals.break;
      return b.ms - a.ms;
    });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["attendance"] });
    void queryClient.invalidateQueries({ queryKey: ["my-shift"] });
  };

  const save = useMutation({
    mutationFn: async (s: { id: string; started_at: string; ended_at: string | null; note: string | null }) => {
      if (!editing || editing.id !== s.id || !canEditMember(editing.user_id)) throw new Error("Shift correction unavailable.");
      const { error } = await supabase
        .from("work_sessions")
        .update({ started_at: s.started_at, ended_at: s.ended_at, note: s.note, edited_by_admin: true })
        .eq("id", s.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Shift updated");
      setEditing(null);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      if (!editing || editing.id !== id || !canEditMember(editing.user_id)) throw new Error("Shift correction unavailable.");
      const { error } = await supabase.from("work_sessions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Shift deleted");
      setEditing(null);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const exportCsv = () => {
    const rows = [["Member", "Email", "Day", "Start", "End", "Hours", "Available hours", "Break hours", "Unavailable hours", "Auto log out", "Note", "Edited by admin"]];
    for (const s of filtered) {
      const m = members.find((x) => x.id === s.user_id);
      const t = shiftTotals(s);
      rows.push([
        m?.full_name ?? "",
        m?.email ?? "",
        dayKey(s.started_at),
        new Date(s.started_at).toLocaleString(),
        s.ended_at ? new Date(s.ended_at).toLocaleString() : "Still working",
        (sessionMs(s, now) / 3600000).toFixed(2),
        (t.available / 3600000).toFixed(2),
        (t.break / 3600000).toFixed(2),
        (t.unavailable / 3600000).toFixed(2),
        s.auto_ended ? "yes" : "no",
        s.note ?? "",
        s.edited_by_admin ? "yes" : "no",
      ]);
    }
    const csv = rows.map((r) => r.map((c) => `"${safeCell(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance_${from}_to_${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const setPreset = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() - (days - 1));
    setFrom(toInputDate(d));
    setTo(toInputDate(new Date()));
  };

  const openMember = (id: string) => {
    setSnapshotMember(id);
    setTab("member");
  };

  return (
    <AppShell title="Attendance" subtitle="Live board, team overview and each member's snapshot">
      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="live">Live board</TabsTrigger>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="member">Member snapshot</TabsTrigger>
          {(role === "admin" || role === "hr_consultant") && <TabsTrigger value="holidays">Holidays &amp; leaves</TabsTrigger>}
        </TabsList>

        {(role === "admin" || role === "hr_consultant") && <TabsContent value="holidays"><HolidaysLeaves /></TabsContent>}
        <TabsContent value="live">
          <AttendanceLiveBoard members={members} onOpen={openMember} />
        </TabsContent>

        <TabsContent value="member" className="space-y-4">
          <Select value={snapshotMember ?? ""} onValueChange={setSnapshotMember}>
            <SelectTrigger className="h-9 w-72"><SelectValue placeholder="Choose a member" /></SelectTrigger>
            <SelectContent>
              {members.map((m) => (
                <SelectItem key={m.id} value={m.id}>{m.full_name || m.email}</SelectItem>
              ))}
              {members.length === 0 && (
                <p className="px-3 py-2 text-sm text-muted-foreground">{membersPending ? "Loading members…" : "No members found"}</p>
              )}
            </SelectContent>
          </Select>
          {membersError && (
            <p className="text-sm text-destructive">Couldn't load members. <button type="button" className="underline" onClick={() => void refetchMembers()}>Try again</button></p>
          )}
          {snapshotMember && activeIds.has(snapshotMember) ? (
            canEditMember(snapshotMember) ? (
              <MemberAttendance key={snapshotMember} userId={snapshotMember} onEditShift={setEditing} />
            ) : (
              <MemberAttendance key={snapshotMember} userId={snapshotMember} correctionBlockedReason={role === "hr_consultant" && snapshotMember === user?.id ? "You can't correct your own shift" : ""} />
            )
          ) : (
            <p className="surface-panel px-4 py-8 text-center text-sm text-muted-foreground">
              Choose a member, or click one on the Live board or Overview, to see their month, every shift and their violations.
            </p>
          )}
        </TabsContent>

        <TabsContent value="overview" className="space-y-5">
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <Label className="text-xs">From</Label>
            <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="h-9 w-40" />
          </div>
          <div>
            <Label className="text-xs">To</Label>
            <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="h-9 w-40" />
          </div>
          <Button size="sm" variant="outline" onClick={() => setPreset(1)}>Today</Button>
          <Button size="sm" variant="outline" onClick={() => setPreset(7)}>7 days</Button>
          <Button size="sm" variant="outline" onClick={() => setPreset(30)}>30 days</Button>
          <Select value={memberFilter} onValueChange={setMemberFilter}>
            <SelectTrigger className="h-9 w-56"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All members</SelectItem>
              {members.map((m) => (
                <SelectItem key={m.id} value={m.id}>{m.full_name || m.email}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" variant="outline" className="ml-auto" onClick={exportCsv} disabled={!filtered.length}>
            <Download className="size-4" /> Export CSV
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
          {[
            ["Logged in now", String(openNow.filter((s) => activeIds.has(s.user_id)).length)],
            ["Total hours", formatDuration(totalMs)],
            ["Available", formatDuration(rangeTotals.available)],
            ["Break", formatDuration(rangeTotals.break)],
            ["Unavailable", formatDuration(rangeTotals.unavailable)],
            ["Violations", String(filteredViolations.length)],
            ["Shifts", String(filtered.length)],
            ["Avg per worked day", dayCount ? formatDuration(totalMs / dayCount) : "—"],
          ].map(([label, value]) => (
            <div key={label} className="surface-panel px-4 py-3">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="text-xl font-semibold tabular-nums">{value}</p>
            </div>
          ))}
        </div>

        {longOpen.length > 0 && (
          <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <div>
              Running over 12 hours — probably forgot to end work:{" "}
              {longOpen.map((s, i) => (
                canEditMember(s.user_id) ? (
                  <button key={s.id} className="font-medium underline" onClick={() => setEditing(s)}>
                    {memberName(s.user_id)}{i < longOpen.length - 1 ? ", " : ""}
                  </button>
                ) : (
                  <span key={s.id} className="font-medium" title={role === "hr_consultant" && s.user_id === user?.id ? "You can't correct your own shift" : undefined}>
                    {memberName(s.user_id)}{i < longOpen.length - 1 ? ", " : ""}
                  </span>
                )
              ))}
            </div>
          </div>
        )}

        <div className="surface-panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <p className="text-sm font-semibold">Members in this period</p>
            <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortKey)}>
              <SelectTrigger className="h-8 w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="hours">Sort: most hours</SelectItem>
                <SelectItem value="violations">Sort: most violations</SelectItem>
                <SelectItem value="unavailable">Sort: most Unavailable</SelectItem>
                <SelectItem value="break">Sort: most Break</SelectItem>
                <SelectItem value="name">Sort: name</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">Member</th>
                  <th className="px-3 py-2 text-left font-medium">Now</th>
                  <th className="px-3 py-2 text-right font-medium">Hours</th>
                  <th className="px-3 py-2 text-right font-medium">Available</th>
                  <th className="px-3 py-2 text-right font-medium">Break</th>
                  <th className="px-3 py-2 text-right font-medium">Unavailable</th>
                  <th className="px-3 py-2 text-right font-medium">Violations</th>
                  <th className="px-3 py-2 text-right font-medium">Days</th>
                  <th className="px-4 py-2 text-right font-medium">Shifts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {summary.map(({ member, ms, days, shifts, open, totals, violationCount }) => {
                  const status = (open?.current_status ?? "available") as WorkStatus;
                  return (
                    <tr key={member.id} className="cursor-pointer hover:bg-accent/50" onClick={() => openMember(member.id)}>
                      <td className="px-4 py-2">
                        <p className="font-medium">{member.full_name || member.email}</p>
                        <p className="text-xs text-muted-foreground">{member.email}</p>
                      </td>
                      <td className="px-3 py-2">
                        {open ? (
                          <Badge variant="outline" className="gap-1.5 whitespace-nowrap">
                            <span className={cn("size-2 rounded-full", STATUS_DOT[status])} />
                            {STATUS_LABEL[status]} since {formatTime(open.status_since ?? open.started_at)}
                          </Badge>
                        ) : (
                          <Badge variant="secondary">Logged out</Badge>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatDuration(ms)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatDuration(totals.available)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatDuration(totals.break)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatDuration(totals.unavailable)}</td>
                      <td className={cn("px-3 py-2 text-right tabular-nums", violationCount > 0 && "font-semibold text-destructive")}>{violationCount}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{days}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">{shifts}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">Click a member to open their snapshot with every shift.</p>
        </div>

        <div className="surface-panel overflow-hidden">
          <div className="border-b border-border px-4 py-3">
            <p className="text-sm font-semibold">Violations</p>
            <p className="text-xs text-muted-foreground">
              1st and 2nd strike in a month: HR / Quality and Admin are warned. 3rd strike onwards: the member is emailed.
              Under 7.5 hours Available: the member is emailed straight away.
            </p>
          </div>
          {filteredViolations.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">No violations in this period.</p>
          ) : (
            <div className="max-h-[28rem] divide-y divide-border overflow-y-auto">
              {filteredViolations.map((v) => (
                <div key={v.id} className="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
                  <span className="w-36 text-xs text-muted-foreground">
                    {new Date(v.created_at).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </span>
                  <button className="min-w-40 text-left font-medium hover:underline" onClick={() => openMember(v.user_id)}>
                    {v.user_name || v.user_email || memberName(v.user_id)}
                  </button>
                  <span className="min-w-64 flex-1">{RULE_LABEL[v.rule]} · {v.minutes} min</span>
                  {v.strike_number ? <Badge variant="outline">Strike {v.strike_number}</Badge> : null}
                  <span className={cn("text-xs", v.email_error && !v.member_emailed_at && !v.staff_emailed_at ? "text-destructive" : "text-muted-foreground")}>
                    {emailStatus(v)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
        </TabsContent>
      </Tabs>

      {editing && canEditMember(editing.user_id) && (
        <EditDialog
          session={editing}
          name={memberName(editing.user_id)}
          busy={save.isPending || remove.isPending}
          onClose={() => setEditing(null)}
          onSave={(v) => save.mutate({ id: editing.id, ...v })}
          onDelete={() => {
            if (confirm("Delete this shift? This cannot be undone.")) remove.mutate(editing.id);
          }}
        />
      )}
    </AppShell>
  );
}

function EditDialog({
  session,
  name,
  busy,
  onClose,
  onSave,
  onDelete,
}: {
  session: WorkSession;
  name: string;
  busy: boolean;
  onClose: () => void;
  onSave: (v: { started_at: string; ended_at: string | null; note: string | null }) => void;
  onDelete: () => void;
}) {
  const [start, setStart] = useState(toLocalInput(session.started_at));
  const [end, setEnd] = useState(session.ended_at ? toLocalInput(session.ended_at) : "");
  const [note, setNote] = useState(session.note ?? "");

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit shift — {name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Start</Label>
            <Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div>
            <Label>End (leave empty if still working)</Label>
            <Input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>
          <div>
            <Label>Note</Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Forgot to end work" />
          </div>
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="outline" className="text-destructive" disabled={busy} onClick={onDelete}>
            <Trash2 className="size-4" /> Delete
          </Button>
          <Button
            disabled={busy || !start}
            onClick={() => {
              const s = new Date(start);
              const e = end ? new Date(end) : null;
              if (e && e < s) {
                toast.error("End must be after start.");
                return;
              }
              onSave({ started_at: s.toISOString(), ended_at: e ? e.toISOString() : null, note: note.trim() || null });
            }}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
