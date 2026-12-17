import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { type Period, type WorkStatus } from "@/lib/attendance-rules";
import { usesOwnAttendance } from "@/lib/roles";

export type MyShift = {
  id: string;
  started_at: string;
  ended_at: string | null;
  current_status: WorkStatus | null;
  status_since: string | null;
  auto_ended: boolean;
};

/** The signed-in person's current attendance shift and its status periods. */
export function useMyShift() {
  const { user, role } = useAuth();
  const queryClient = useQueryClient();
  const enabled = Boolean(user) && usesOwnAttendance(role);

  const query = useQuery({
    queryKey: ["my-shift", user?.id],
    enabled,
    refetchInterval: 60000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      if (!user || !enabled) return { open: null, last: null, periods: [] as Period[] };
      const { data, error } = await supabase
        .from("work_sessions")
        .select("id, started_at, ended_at, current_status, status_since, auto_ended")
        .eq("user_id", user.id)
        .order("started_at", { ascending: false })
        .limit(1);
      if (error) throw error;
      const last = (data?.[0] ?? null) as MyShift | null;
      let open = last && !last.ended_at ? last : null;
      // A shift past its 9 hours is over even before the scheduled check closes it.
      let periods: Period[] = [];
      if (open) {
        const { data: rows, error: pErr } = await supabase
          .from("work_status_periods")
          .select("id, status, started_at, ended_at")
          .eq("session_id", open.id)
          .order("started_at");
        if (pErr) throw pErr;
        periods = (rows ?? []) as Period[];
      }
      return { open, last, periods };
    },
  });

  const setStatus = useMutation({
    mutationFn: async (status: WorkStatus | "logged_out") => {
      if (!enabled) throw new Error("Own attendance is unavailable for this role.");
      const { error } = await supabase.rpc("work_set_status", { p_status: status });
      if (error) throw error;
      return status;
    },
    onSuccess: (status) => {
      toast.success(
        status === "logged_out" ? "Logged out — your day has ended" : status === "available" ? "You're Available" : `Status: ${status === "break" ? "Break" : "Unavailable"}`,
      );
      void queryClient.invalidateQueries({ queryKey: ["my-shift"] });
      void queryClient.invalidateQueries({ queryKey: ["attendance"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return { enabled, loading: enabled && query.isLoading, ...query.data, setStatus };
}
