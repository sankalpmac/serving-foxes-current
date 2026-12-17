import { Clock, Loader2, LogIn } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useMyShift } from "@/hooks/useMyShift";
import { formatTime } from "@/lib/attendance";
import { DailySalesNote } from '@/components/DailySalesNote';

/** Shown only to roles that use their own attendance. */
export function AttendanceGate() {
  const { enabled, last, setStatus } = useMyShift();
  if (!enabled) return null;
  const lastEnd = last?.ended_at ?? null;
  const endedToday = lastEnd && new Date(lastEnd).toDateString() === new Date().toDateString();

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="surface-panel w-full max-w-md space-y-4 p-6 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Clock className="size-6" />
        </div>
        <div>
          <h2 className="text-lg font-semibold">Log in to start your day</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            You need to log in to Attendance before you can use the CMS. You'll start as Available.
          </p>
        </div>
        {endedToday && lastEnd ? (
          <p className="rounded-md border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            Your last shift {last?.auto_ended ? "ended automatically after 9 hours" : "ended"} at {formatTime(lastEnd)}.
          </p>
        ) : null}
        <Button className="w-full" disabled={setStatus.isPending} onClick={() => setStatus.mutate("available")}>
          {setStatus.isPending ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />}
          Log in
        </Button>
        <DailySalesNote compact/>
      </div>
    </div>
  );
}
