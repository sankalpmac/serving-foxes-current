import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { supabase } from "@/integrations/supabase/client";
import { RULE_LABEL, type ViolationRule } from "@/lib/attendance-rules";
import { cn } from "@/lib/utils";

export type AttendanceViolation = {
  id: string;
  user_id: string;
  rule: ViolationRule;
  minutes: number;
  strike_number: number | null;
  notify_member: boolean;
  notify_staff: boolean;
  member_emailed_at: string | null;
  staff_emailed_at: string | null;
  email_error: string | null;
  user_name: string | null;
  user_email: string | null;
  seen_at: string | null;
  created_at: string;
};

export const VIOLATION_COLUMNS =
  "id, user_id, rule, minutes, strike_number, notify_member, notify_staff, member_emailed_at, staff_emailed_at, email_error, user_name, user_email, seen_at, created_at";

export function emailStatus(v: AttendanceViolation) {
  if (v.notify_member) return v.member_emailed_at ? "Member emailed" : v.email_error ? `Email failed: ${v.email_error}` : "Emailing member…";
  if (v.notify_staff) return v.staff_emailed_at ? "HR & Admin emailed" : v.email_error ? `Email failed: ${v.email_error}` : "Emailing HR & Admin…";
  return "";
}

/** Bell with attendance warnings for Admin and HR / Quality consultants. */
export function AttendanceAlerts() {
  const queryClient = useQueryClient();
  const { data = [] } = useQuery({
    queryKey: ["attendance", "alerts"],
    refetchInterval: 60000,
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("attendance_violations")
        .select(VIOLATION_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(40);
      if (error) throw error;
      return rows as AttendanceViolation[];
    },
  });
  const unseen = data.filter((v) => !v.seen_at);

  const markSeen = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("mark_attendance_alerts_seen", { p_ids: unseen.map((v) => v.id) });
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["attendance"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="relative" aria-label="Attendance warnings">
          <Bell className="size-4" />
          {unseen.length > 0 && (
            <span className="absolute -top-1.5 -right-1.5 flex min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
              {unseen.length}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <p className="text-sm font-semibold">Attendance warnings</p>
          <Button size="sm" variant="ghost" disabled={!unseen.length || markSeen.isPending} onClick={() => markSeen.mutate()}>
            Mark all as seen
          </Button>
        </div>
        <div className="max-h-96 divide-y divide-border overflow-y-auto">
          {data.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">No attendance warnings yet.</p>
          ) : (
            data.map((v) => (
              <div key={v.id} className={cn("px-3 py-2 text-sm", !v.seen_at && "bg-primary/5")}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{v.user_name || v.user_email || "Team member"}</span>
                  <span className="text-xs text-muted-foreground">
                    {new Date(v.created_at).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
                <p className="text-xs">{RULE_LABEL[v.rule]} · {v.minutes} min</p>
                <p className="text-xs text-muted-foreground">
                  {v.strike_number ? `Strike ${v.strike_number} this month · ` : ""}
                  {emailStatus(v)}
                </p>
              </div>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
