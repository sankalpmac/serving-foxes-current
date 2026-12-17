import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { LeadTimelineSheet, type TimelineLead } from "@/components/LeadTimelineSheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import { BUCKET_CLASS, BUCKET_LABEL, followUpBucket, formatFollowUp } from "@/lib/followups";
import { MemberReminders } from './MemberReminders';
import { useAuth } from '@/hooks/useAuth';
import { remindersAllowed } from '@/lib/member-reminders';
import { useMemberReminders } from '@/hooks/useMemberReminders';

export type FollowUpKind = "active" | "callbacks" | "undated" | "scheduled" | "overdue" | "today" | "upcoming";

type Row = TimelineLead & {
  follow_up_at: string | null;
  follow_up_note: string | null;
  follow_up_attempts: number;
};

const TITLE: Record<FollowUpKind, string> = {
  active: "All follow-ups",
  callbacks: "Callback follow-ups",
  undated: "No date set",
  scheduled: "Due & scheduled follow-ups",
  overdue: "Overdue follow-ups",
  today: "Today's follow-ups",
  upcoming: "Upcoming follow-ups",
};

const HINT: Record<FollowUpKind, string> = {
  active: "soonest first",
  callbacks: "soonest first",
  undated: "no date set",
  scheduled: "soonest first",
  overdue: "oldest first",
  today: "soonest first",
  upcoming: "soonest first",
};

const PAGE = 50;

/** Right-side list of one member's follow-up leads, opened from the Performance boxes. */
export function FollowUpLeadsSheet({
  member,
  tz,
  kind,
  onClose,
  canOpenLeads = true,
}: {
  member: string;
  tz: string;
  kind: FollowUpKind | null;
  onClose: () => void;
  /** False when the viewer may see the list but not the leads' timelines (HR viewing someone else). */
  canOpenLeads?: boolean;
}) {
  const [page, setPage] = useState(0);
  const {user,role,isAdmin}=useAuth();
  const connected = canOpenLeads && remindersAllowed(user?.id,member,isAdmin,role);
  const shared = useMemberReminders(connected?member:'','all','all',0,undefined,false,{},kind?{kind}:{});
  const [lead, setLead] = useState<TimelineLead | null>(null);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["member-followup-leads", member, kind, tz, page],
    enabled: Boolean(kind) && !connected,
    refetchInterval: kind ? 10_000 : false,
    queryFn: async () => {
      const { data, error } = await (
        supabase.rpc as unknown as (n: string, a: object) => Promise<{ data: unknown; error: Error | null }>
      )("performance_followup_page", { p_user: member, p_kind: kind, p_tz: tz, p_page: page });
      if (error) throw error;
      return data as { count: number; rows: Row[] };
    },
  });
  const rows = data?.rows ?? [];

  return (
    <>
      <Sheet
        open={Boolean(kind)}
        onOpenChange={(o) => {
          if (!o) {
            onClose();
            setPage(0);
          }
        }}
      >
        <SheetContent className={`flex flex-col gap-0 overflow-y-auto ${connected?'sm:max-w-3xl':'sm:max-w-lg'}`}>
          <SheetHeader className="text-left">
            <SheetTitle>{kind ? TITLE[kind] : ""}</SheetTitle>
            <SheetDescription>
              {connected ? `${shared.data?.total ?? '…'} prospects` : data && kind
                ? `${data.count.toLocaleString()} · ${HINT[kind]}`
                : "Loading…"}
            </SheetDescription>
          </SheetHeader>
          {connected ? (
            kind ? <div className="py-4"><MemberReminders key={kind} member={member} listKind={kind} /></div> : null
          ) : isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : error ? (
            <div role="alert" className="space-y-2 text-sm text-destructive"><p>Couldn't load follow-ups: {error.message}</p><Button variant="outline" onClick={() => void refetch()}>Retry</Button></div>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No leads here.</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border">
              {rows.map((l) => {
                const bucket = followUpBucket(l.follow_up_at);
                return (
                  <li key={l.id}>
                    <Button variant="ghost"
                      type="button"
                      disabled={!canOpenLeads}
                      onClick={() => setLead(l)}
                      className="h-auto w-full items-start justify-between gap-3 whitespace-normal rounded-none px-3 py-2 text-left disabled:opacity-100"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{l.full_name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {[l.company, l.phone ?? l.email].filter(Boolean).join(" · ") || "—"}
                        </p>
                        {l.follow_up_note ? (
                          <p className="truncate text-xs text-muted-foreground">{l.follow_up_note}</p>
                        ) : null}
                      </div>
                      <div className="shrink-0 text-right text-xs text-muted-foreground">
                        {l.follow_up_at ? (
                          <>
                            <Badge className={BUCKET_CLASS[bucket]}>{BUCKET_LABEL[bucket]}</Badge>
                            <p className="mt-0.5">{formatFollowUp(l.follow_up_at)}</p>
                          </>
                        ) : <Badge className={BUCKET_CLASS.none}>{BUCKET_LABEL.none}</Badge>}
                        {l.last_call_outcome ? <p className="capitalize">{l.last_call_outcome}</p> : null}
                      </div>
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
          {!connected && data && data.count > PAGE ? <div className="mt-3 flex items-center justify-between gap-2"><Button variant="outline" size="icon" aria-label="Previous follow-ups" disabled={!page || isFetching} onClick={() => setPage(n => n - 1)}><ChevronLeft /></Button><span className="text-xs text-muted-foreground">{page * PAGE + 1}–{Math.min((page + 1) * PAGE, data.count)} of {data.count}</span><Button variant="outline" size="icon" aria-label="Next follow-ups" disabled={(page + 1) * PAGE >= data.count || isFetching} onClick={() => setPage(n => n + 1)}><ChevronRight /></Button></div> : null}
        </SheetContent>
      </Sheet>
      <LeadTimelineSheet lead={lead} onClose={() => setLead(null)} />
    </>
  );
}
