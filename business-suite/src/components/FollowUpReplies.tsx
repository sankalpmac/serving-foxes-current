import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ChevronDown, Mail, MessageCircle, Reply, Send } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { groupProspectReplies, isCustomerEmailReply, replyPreview, type ProspectReply, type ProspectReplyChannel } from '@/lib/prospect-replies';
import { reminderTime } from '@/lib/member-reminders';

const CHANNEL_LABEL: Record<ProspectReplyChannel, string> = { email: 'Email', sms: 'SMS', whatsapp: 'WhatsApp' };
const CHANNEL_ICON = { email: Mail, sms: Send, whatsapp: MessageCircle };

export function FollowUpReplies({ member, everyone, onOpenProspect }: { member: string; everyone: boolean; onOpenProspect: (leadId: string) => void }) {
  const [open, setOpen] = useState(false);
  const [activeLeadId, setActiveLeadId] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ['follow-up-replies', member, everyone],
    enabled: Boolean(member),
    refetchInterval: 30_000,
    queryFn: async () => {
      // Replies belong to the member who started that channel's conversation, plus the current assignee.
      const { data, error } = await supabase.rpc('member_prospect_replies', { _member: member, _everyone: everyone });
      if (error) throw error;
      const replies: ProspectReply[] = [];
      const counts = { email: 0, sms: 0, whatsapp: 0 };
      for (const row of data ?? []) {
        if (!row.lead_id) continue;
        const channel = row.channel as ProspectReplyChannel;
        if (channel === 'email' && !isCustomerEmailReply(row.classification as never)) continue;
        counts[channel] += 1;
        replies.push({
          id: row.id, leadId: row.lead_id, channel, body: row.body ?? '', at: row.at,
          from: row.from_addr, subject: row.subject, leadName: row.lead_name, company: row.company,
        });
      }
      return { groups: groupProspectReplies(replies), counts };
    },
  });

  const groups = query.data?.groups ?? [];
  const active = groups.find(group => group.leadId === activeLeadId) ?? null;
  const total = query.data ? query.data.counts.email + query.data.counts.sms + query.data.counts.whatsapp : null;

  return <>
    <section className="overflow-hidden rounded-lg border border-primary/30 bg-primary/5" aria-label="My prospect replies">
      <button type="button" className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left" aria-expanded={open} onClick={() => setOpen(value => !value)}>
        <span className="mr-auto flex items-center gap-2 font-semibold"><Reply className="size-4 text-primary" />See my replies{total !== null ? <Badge variant="secondary">{total}</Badge> : null}</span>
        <span className="flex flex-wrap gap-1.5 text-xs text-muted-foreground">
          <Badge variant="outline">Email {query.data?.counts.email ?? '—'}</Badge>
          <Badge variant="outline">SMS {query.data?.counts.sms ?? '—'}</Badge>
          <Badge variant="outline">WhatsApp {query.data?.counts.whatsapp ?? '—'}</Badge>
        </span>
        <ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open ? <div className="border-t border-primary/20 bg-background px-4 py-2">
        {query.error ? <div role="alert" className="flex flex-wrap items-center gap-2 py-3 text-sm text-destructive">Could not load replies.<Button size="sm" variant="outline" onClick={() => void query.refetch()}>Retry</Button></div>
          : query.isPending ? <p className="py-3 text-sm text-muted-foreground">Loading replies…</p>
            : groups.length === 0 ? <p className="py-3 text-sm text-muted-foreground">No prospect replies yet.</p>
              : <div className="divide-y divide-border">{groups.slice(0, 50).map(group => {
                const latest = group.replies[0]!;
                const Icon = CHANNEL_ICON[latest.channel];
                return <button key={group.leadId} type="button" className="flex w-full flex-col items-start gap-2 py-3 text-left sm:flex-row sm:items-center" onClick={() => setActiveLeadId(group.leadId)}>
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10"><Icon className="size-4 text-primary" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-medium">{group.leadName}</span>{group.company && group.company !== group.leadName ? <span className="text-xs text-muted-foreground">{group.company}</span> : null}<Badge variant="outline">{CHANNEL_LABEL[latest.channel]}</Badge>{group.replies.length > 1 ? <span className="text-xs text-muted-foreground">{group.replies.length} loaded replies</span> : null}</span>
                    <span className="mt-1 block break-words text-sm text-muted-foreground">{replyPreview(latest.body)}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{reminderTime(latest.at)} UK</span>
                </button>;
              })}</div>}
      </div> : null}
    </section>

    <Dialog open={Boolean(active)} onOpenChange={value => !value && setActiveLeadId(null)}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{active?.leadName ?? 'Prospect replies'}</DialogTitle>
          <DialogDescription>{active?.company || 'Replies from Email, SMS and WhatsApp'}</DialogDescription>
        </DialogHeader>
        {active ? <div className="space-y-4">
          <Button variant="outline" onClick={() => { onOpenProspect(active.leadId); setActiveLeadId(null); }}>Open prospect<ArrowRight className="size-4" /></Button>
          <ol className="space-y-3">{active.replies.map(item => {
            const Icon = CHANNEL_ICON[item.channel];
            return <li key={item.id} className="rounded-lg border border-border p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm"><Icon className="size-4 text-primary" /><span className="font-medium">{CHANNEL_LABEL[item.channel]} reply</span><span className="ml-auto text-xs text-muted-foreground">{reminderTime(item.at)} UK</span></div>
              {item.subject ? <p className="mt-2 text-sm font-medium">{item.subject}</p> : null}
              <p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.body || 'Reply received without message text.'}</p>
              {item.from ? <p className="mt-2 break-all text-xs text-muted-foreground">From {item.from}</p> : null}
            </li>;
          })}</ol>
        </div> : null}
      </DialogContent>
    </Dialog>
  </>;
}
