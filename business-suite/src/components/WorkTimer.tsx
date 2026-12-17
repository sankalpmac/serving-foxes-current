import { useEffect, useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMyShift } from "@/hooks/useMyShift";
import { formatClock, formatDuration } from "@/lib/attendance";
import { SHIFT_MS, shiftCutoff, statusTotals, STATUS_LABEL, type WorkStatus } from "@/lib/attendance-rules";
import { cn } from "@/lib/utils";

export const STATUS_DOT: Record<WorkStatus, string> = {
  available: "bg-success",
  break: "bg-warning",
  unavailable: "bg-destructive",
};

/** Attendance status picker with live shift and status timers. */
export function WorkTimer() {
  const { enabled, open, periods = [], setStatus } = useMyShift();
  const [now, setNow] = useState(() => Date.now());
  const [confirmOut, setConfirmOut] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [open]);

  if (!enabled || !open) return null;

  const status = (open.current_status ?? "available") as WorkStatus;
  const cutoff = shiftCutoff(open, now);
  const totals = statusTotals(periods, cutoff);
  const inStatus = open.status_since ? Math.max(0, now - new Date(open.status_since).getTime()) : 0;
  const shiftLeft = Math.max(0, new Date(open.started_at).getTime() + SHIFT_MS - now);

  return (
    <div className="flex items-center gap-2 rounded-md border border-border bg-background px-2 py-1">
      <div className="text-right leading-tight">
        <p className="font-mono text-sm font-semibold tabular-nums">{formatClock(inStatus)}</p>
        <p className="text-[11px] text-muted-foreground" title="Time in each status this shift">
          A {formatDuration(totals.available)} · B {formatDuration(totals.break)} · U {formatDuration(totals.unavailable)}
        </p>
      </div>
      <Select
        value={status}
        disabled={setStatus.isPending}
        onValueChange={(v) => {
          if (v === "logged_out") setConfirmOut(true);
          else setStatus.mutate(v as WorkStatus);
        }}
      >
        <SelectTrigger className="h-8 w-36" aria-label="Attendance status">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(["available", "break", "unavailable"] as WorkStatus[]).map((s) => (
            <SelectItem key={s} value={s}>
              <span className="flex items-center gap-2">
                <span className={cn("size-2 rounded-full", STATUS_DOT[s])} />
                {STATUS_LABEL[s]}
              </span>
            </SelectItem>
          ))}
          <SelectItem value="logged_out">
            <span className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-muted-foreground" />
              Log out
            </span>
          </SelectItem>
        </SelectContent>
      </Select>

      <AlertDialog open={confirmOut} onOpenChange={setConfirmOut}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Log out and end your day?</AlertDialogTitle>
            <AlertDialogDescription>
              Your shift ends now and you won't be able to use the CMS until you log in again.
              {shiftLeft > 0 ? ` There are ${formatDuration(shiftLeft)} left in your 9-hour shift.` : ""} So far you have{" "}
              {formatDuration(totals.available)} Available; a shift needs at least 7h 30m.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay logged in</AlertDialogCancel>
            <AlertDialogAction onClick={() => setStatus.mutate("logged_out")}>Log out</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
