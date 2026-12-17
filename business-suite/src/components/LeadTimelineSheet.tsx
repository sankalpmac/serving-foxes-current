import { emailReplyOutcome } from '@/lib/email-reply-screening';
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, Check, History, Loader2, Mail, MailOpen, Phone, PhoneCall, Plus, Reply, Send, UserMinus, UserPlus } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { LeadFollowUpProgress } from "@/components/FollowUpHub";
import { FollowUpSection } from "@/components/FollowUpSection";
import { formatFollowUp } from "@/lib/followups";
import { sendLemlistReply } from "@/lib/lemlist.functions";
import { ContactPreferenceButton } from '@/components/ContactPreferenceButton';
import { LeadReminderList } from '@/components/MemberReminders';

export type TimelineLead = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  job_title: string | null;
  website?: string | null;
  source: string | null;
  status: string;
  notes: string | null;
  call_status: string | null;
  last_call_outcome: string | null;
  created_at: string;
  extra_emails?: string[] | null;
  unread_reply_at?: string | null;
  contact_stopped_at?: string | null;
};
type Lead = TimelineLead;

function humanize(value: string) {
  return value.split(/[\s_]+/).filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join(" ");
}

function CallStatusBadge({ status }: { status: string }) {
  const cls =
    status === "called" ? "bg-success text-success-foreground"
    : status === "assigned" ? "bg-warning text-warning-foreground" : undefined;
  return <Badge variant="secondary" className={cls}>{humanize(status)}</Badge>;
}

type TimelineEntry = {
  id: string;
  type: string;
  title: string;
  detail: string | null;
  actor: string | null;
  at: string;
  lemlistReplyId?: string;
};

const EVENT_TITLES: Record<string, (detail: string | null) => string> = {
  follow_up_engine: (detail) => detail ?? "Follow-up updated",
  created: () => "Lead added",
  assigned: (detail) => `Assigned to ${detail ?? "a caller"}`,
  unassigned: () => "Unassigned",
  call_started: () => "Call started",
  follow_up_set: (detail) => `Follow-up set for ${detail ? formatFollowUp(detail) : "later"}`,
  follow_up_done: () => "Follow-up done",
};

const EVENT_STYLE: Record<string, { icon: LucideIcon; dot: string }> = {
  created: { icon: Plus, dot: "border-border bg-muted text-muted-foreground" },
  assigned: { icon: UserPlus, dot: "border-warning/50 bg-warning text-warning-foreground" },
  unassigned: { icon: UserMinus, dot: "border-border bg-muted text-muted-foreground" },
  follow_up_set: { icon: CalendarClock, dot: "border-warning/50 bg-warning text-warning-foreground" },
  follow_up_done: { icon: Check, dot: "border-success/50 bg-success text-success-foreground" },
  call_started: { icon: Phone, dot: "border-primary/50 bg-primary text-primary-foreground" },
  email_sent: { icon: Mail, dot: "border-primary/50 bg-primary text-primary-foreground" },
  email_reply: { icon: MailOpen, dot: "border-success/50 bg-success text-success-foreground" },
  lemlist_reply: { icon: MailOpen, dot: "border-success/50 bg-success text-success-foreground" },
  lemlist_sent: { icon: Reply, dot: "border-primary/50 bg-primary text-primary-foreground" },
  outcome: { icon: PhoneCall, dot: "border-success/50 bg-success text-success-foreground" },
};

function dayKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function dayLabel(date: Date) {
  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const diffDays = Math.round((startOfToday - new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) / 86_400_000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export function LeadTimelineSheet({ lead: initialLead, onClose }: { lead: Lead | null; onClose: () => void }) {
  const current=useQuery({queryKey:['reminder-lead',initialLead?.id],enabled:Boolean(initialLead),queryFn:async()=>{if(!initialLead)return null;const r=await supabase.from('leads').select('*').eq('id',initialLead.id).maybeSingle();if(r.error)throw r.error;return r.data;}});
  const lead=current.data??initialLead;
  const open = Boolean(lead);
  const queryClient = useQueryClient();
  const leadId = lead?.id;
  // Replies stay unread (highlighted, in the Replies views) until someone
  // explicitly marks them as read — opening the timeline no longer clears them.
  const [markedReadFor, setMarkedReadFor] = useState<string | null>(null);
  const [marking, setMarking] = useState(false);
  const hasUnread = Boolean(lead?.unread_reply_at) && markedReadFor !== leadId;
  const sendReply = useServerFn(sendLemlistReply);
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  async function submitLemlistReply(replyId: string) {
    setSendingReply(true);
    try {
      const r = await sendReply({ data: { replyId, message: draft } });
      toast.success(`Reply sent to ${r.to ?? "the lead"} from ${r.from}`);
      setReplyingTo(null);
      setDraft("");
      void queryClient.invalidateQueries({ queryKey: ["lead-timeline", leadId] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send the reply");
    } finally {
      setSendingReply(false);
    }
  }
  async function markRepliesRead() {
    if (!leadId) return;
    setMarking(true);
    const { error } = await supabase.rpc("mark_lead_replies_seen", { _lead_id: leadId });
    setMarking(false);
    if (error) {
      toast.error(`Couldn't mark as read: ${error.message}`);
      return;
    }
    setMarkedReadFor(leadId);
    toast.success("Reply marked as read");
    void queryClient.invalidateQueries({ queryKey: ["leads"] });
    void queryClient.invalidateQueries({ queryKey: ["my-leads"] });
  }
  const { data: entries = [], isLoading } = useQuery({
    queryKey: ["lead-timeline", lead?.id],
    enabled: open && Boolean(lead?.id),
    queryFn: async () => {
      const [eventsRes, logsRes, sentRes, repliesRes, lemlistRes, lemlistSentRes, canEmailRes] = await Promise.all([
        supabase
          .from("lead_events")
          .select("id, type, detail, actor_name, created_at")
          .eq("lead_id", lead!.id)
          .order("created_at", { ascending: false })
          .limit(100),
        supabase
          .from("call_logs")
          .select("id, outcome, notes, created_at, caller_id")
          .eq("lead_id", lead!.id)
          .order("created_at", { ascending: false })
          .limit(100),
        supabase
          .from("lead_emails")
          .select("id, kind, template_name, sender_email, to_email, subject, body, sent_by_name, sent_at")
          .eq("lead_id", lead!.id)
          .order("sent_at", { ascending: false })
          .limit(50),
        supabase
          .from("lead_email_replies")
          .select("id, kind, from_email, body, snippet, received_at, classification")
          .eq("lead_id", lead!.id)
          .order("received_at", { ascending: false })
          .limit(50),
        supabase
          .from("lemlist_replies")
          .select("id, campaign_name, from_email, to_email, body, snippet, received_at")
          .eq("lead_id", lead!.id)
          .order("received_at", { ascending: false })
          .limit(50),
        supabase
          .from("lemlist_sent")
          .select("id, from_email, body, sent_by_name, sent_at")
          .eq("lead_id", lead!.id)
          .order("sent_at", { ascending: false })
          .limit(50),
        supabase.rpc("can_email_lead", { _lead_id: lead!.id }),
      ]);
      const canReply = Boolean(canEmailRes.data);
      if (eventsRes.error) throw eventsRes.error;
      if (logsRes.error) throw logsRes.error;
      const callerIds = Array.from(new Set(logsRes.data.map((log) => log.caller_id)));
      const callerNames = new Map<string, string>();
      if (callerIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, full_name, email")
          .in("id", callerIds);
        for (const p of profiles ?? []) callerNames.set(p.id, p.full_name ?? p.email);
      }
      const label = (kind: string) => (kind === "energy" ? "Energy" : "Funding");
      const fromSent = (sentRes.data ?? []).map((m) => ({
        id: `email-${m.id}`,
        type: "email_sent",
        title: `${label(m.kind)} email${m.template_name ? ` "${m.template_name}"` : ""} sent`,
        detail: `${m.subject}\n\n${m.body}`,
        actor: m.sent_by_name,
        at: m.sent_at,
      }));
      const fromReplies = (repliesRes.data ?? []).map((r) => ({
        id: `reply-${r.id}`,
        type: emailReplyOutcome(r.classification).type,
        title: `${emailReplyOutcome(r.classification).status}, ${label(r.kind)}`,
        detail: r.body || r.snippet,
        actor: r.from_email,
        at: r.received_at,
      }));
      const fromLemlist = (lemlistRes.data ?? []).map((r) => ({
        id: `lemlist-${r.id}`,
        type: "lemlist_reply",
        title: `lemlist reply · ${r.campaign_name ?? "campaign"}${r.to_email ? ` (to ${r.to_email})` : ""}`,
        detail: r.body || r.snippet,
        actor: r.from_email,
        at: r.received_at,
        lemlistReplyId: canReply ? r.id : undefined,
      }));
      const fromLemlistSent = (lemlistSentRes.data ?? []).map((m) => ({
        id: `lemlist-sent-${m.id}`,
        type: "lemlist_sent",
        title: `Replied through lemlist from ${m.from_email ?? "the campaign inbox"}`,
        detail: m.body,
        actor: m.sent_by_name,
        at: m.sent_at,
      }));
      const fromEvents = (
        eventsRes.data as {
          id: string;
          type: string;
          detail: string | null;
          actor_name: string | null;
          created_at: string;
        }[]
      ).filter((event) => !["email_sent", "email_reply", "lemlist_reply", "lemlist_reply_sent"].includes(event.type)).map((event) => ({
        id: event.id,
        type: event.type,
        title: (EVENT_TITLES[event.type] ?? ((d) => humanize(event.type)))(event.detail),
        detail: null,
        actor: event.actor_name,
        at: event.created_at,
      }));
      const fromLogs = (
        logsRes.data as {
          id: string;
          outcome: string;
          notes: string | null;
          created_at: string;
          caller_id: string;
        }[]
      ).map((log) => ({
        id: `call-${log.id}`,
        type: "outcome",
        title: `Outcome logged: ${humanize(log.outcome)}`,
        detail: log.notes,
        actor: callerNames.get(log.caller_id) ?? null,
        at: log.created_at,
      }));
      return ([...fromEvents, ...fromLogs, ...fromSent, ...fromReplies, ...fromLemlist, ...fromLemlistSent] as TimelineEntry[]).sort((a, b) => (a.at < b.at ? 1 : -1));
    },
  });

  const rows = lead
    ? (
        [
          ["Email", lead.email],
          ["Other emails", (lead.extra_emails ?? []).filter((e) => e && e !== lead.email).join(", ") || null],
          ["Phone", lead.phone],
          ["Company", lead.company],
          ["Job title", lead.job_title],
          ["Website", lead.website],
          ["Source", lead.source],
        ] as const
      ).filter(([, value]) => Boolean(value))
    : [];

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="flex flex-col gap-0 overflow-y-auto sm:max-w-md">
        <SheetHeader className="text-left">
          <SheetTitle>{lead?.full_name ?? "Lead details"}</SheetTitle>
          <SheetDescription>
            {[lead?.company, lead?.job_title].filter(Boolean).join(" · ") || "Everything recorded about this lead"}
          </SheetDescription>
        </SheetHeader>
        {lead ? (
          <div className="flex flex-1 flex-col gap-5">
            {hasUnread ? (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2.5 text-sm">
                <span className="flex items-center gap-2 font-medium">
                  <MailOpen className="size-4 text-primary" /> This lead has an unread reply
                </span>
                <Button size="sm" onClick={() => void markRepliesRead()} disabled={marking}>
                  <Check className="size-4" /> {marking ? "Saving…" : "Mark reply as read"}
                </Button>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="secondary">{humanize(lead.status)}</Badge>
              <CallStatusBadge status={lead.call_status ?? "new"} />
              {lead.last_call_outcome ? (
                <Badge variant="outline">{humanize(lead.last_call_outcome)}</Badge>
              ) : null}
            </div>

            <dl className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card/50 text-sm">
              {rows.map(([label, value]) => (
                <div key={label} className="flex gap-3 px-3 py-2">
                  <dt className="w-20 shrink-0 text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 break-words font-medium">{value}</dd>
                </div>
              ))}
              <div className="flex gap-3 px-3 py-2">
                <dt className="w-20 shrink-0 text-muted-foreground">Added</dt>
                <dd className="font-medium">
                  {lead.created_at
                    ? new Date(lead.created_at).toLocaleDateString(undefined, { dateStyle: "medium" })
                    : "—"}
                </dd>
              </div>
            </dl>

            {lead.contact_stopped_at ? <Badge variant="destructive">Contact stopped</Badge> : <><ContactPreferenceButton leadId={lead.id} onStopped={onClose} /><FollowUpSection leadId={lead.id} /><LeadReminderList leadId={lead.id}/><LeadFollowUpProgress leadId={lead.id}/></>}

            {lead.notes ? (
              <p className="whitespace-pre-wrap rounded-lg border border-border bg-card/50 px-3 py-2 text-sm text-muted-foreground">
                {lead.notes}
              </p>
            ) : null}

            <div className="border-t border-border pt-4">
              <h4 className="mb-4 text-sm font-semibold">
                Timeline
                {entries.length > 0 ? (
                  <span className="ml-1.5 font-normal text-muted-foreground">· {entries.length}</span>
                ) : null}
              </h4>
              {isLoading ? (
                <p className="text-sm text-muted-foreground">Loading…</p>
              ) : entries.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>
              ) : (
                <div className="relative">
                  <div aria-hidden className="absolute bottom-2 left-[11px] top-2 w-px bg-border" />
                  <ol>
                    {entries.map((entry, index) => {
                      const date = new Date(entry.at);
                      const showDay =
                        index === 0 ||
                        dayKey(date) !== dayKey(new Date(entries[index - 1]?.at ?? ""));
                      const style = EVENT_STYLE[entry.type] ?? {
                        icon: History,
                        dot: "border-border bg-muted text-muted-foreground",
                      };
                      const Icon = style.icon;
                      const nodes: ReactNode[] = [];
                      if (showDay) {
                        nodes.push(
                          <li
                            key={`day-${dayKey(date)}`}
                            className="relative pb-2 pl-9 pt-0.5"
                          >
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              {dayLabel(date)}
                            </p>
                          </li>,
                        );
                      }
                      nodes.push(
                        <li key={entry.id} className="relative pb-4 pl-9 last:pb-0">
                          <span
                            className={`absolute left-0 top-0 z-10 flex h-6 w-6 items-center justify-center rounded-full border ${style.dot}`}
                          >
                            <Icon className="h-3 w-3" aria-hidden />
                          </span>
                          <div className="flex flex-wrap items-baseline gap-x-2">
                            <span className="text-sm font-medium leading-6">{entry.title}</span>
                            <span className="text-xs text-muted-foreground">
                              {timeLabel(entry.at)}
                            </span>
                          </div>
                          {entry.actor ? (
                            <p className="text-xs text-muted-foreground">
                              {entry.type === "email_reply" || entry.type === "lemlist_reply" ? "from" : "by"} {entry.actor}
                            </p>
                          ) : null}
                          {entry.detail ? (
                            <p
                              className={`mt-1.5 max-h-60 overflow-y-auto whitespace-pre-wrap border-l-2 pl-3 text-sm ${
                                entry.type === "email_reply" || entry.type === "lemlist_reply" ? "border-success text-foreground" : "border-border text-muted-foreground"
                              }`}
                            >
                              {entry.detail}
                            </p>
                          ) : null}
                          {entry.lemlistReplyId ? (
                            replyingTo === entry.lemlistReplyId ? (
                              <div className="mt-2 space-y-2">
                                <Textarea
                                  value={draft}
                                  onChange={(e) => setDraft(e.target.value)}
                                  rows={5}
                                  placeholder="Write your reply… it goes out through lemlist, in the same email thread"
                                  autoFocus
                                />
                                <div className="flex gap-2">
                                  <Button
                                    size="sm"
                                    disabled={sendingReply || !draft.trim()}
                                    onClick={() => void submitLemlistReply(entry.lemlistReplyId!)}
                                  >
                                    {sendingReply ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send reply
                                  </Button>
                                  <Button size="sm" variant="ghost" disabled={sendingReply} onClick={() => setReplyingTo(null)}>
                                    Cancel
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                className="mt-2"
                                onClick={() => {
                                  setReplyingTo(entry.lemlistReplyId!);
                                  setDraft("");
                                }}
                              >
                                <Reply className="size-4" /> Reply
                              </Button>
                            )
                          ) : null}
                        </li>,
                      );
                      return nodes;
                    })}
                  </ol>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
