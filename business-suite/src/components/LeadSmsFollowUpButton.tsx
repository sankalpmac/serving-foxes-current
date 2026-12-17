import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/useAuth';
import { useEmailEditAccess } from '@/hooks/useEmailEditAccess';
import { supabase } from '@/integrations/supabase/client';
import { previewSmsReminder, sendSmsReminder, startSmsFollowups } from '@/lib/sms-followups.functions';
import { previewFollowUp, sendFollowUp } from '@/lib/follow-up-engine.functions';
import { smsMessages } from '@/lib/sms-followups';
import { reminderTime, type Reminder } from '@/lib/member-reminders';

export function LeadSmsFollowUpButton({ lead, reminder }: { lead: Reminder['lead']; reminder: Reminder | null }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<{ id: string; body: string; templateId?: string } | null>(null);
  const [edited, setEdited] = useState(false);
  const { isAdmin, profile } = useAuth();
  const [agreed, setAgreed] = useState(false);
  const startSms = useServerFn(startSmsFollowups);
  const { data: canEdit = false } = useEmailEditAccess();
  const previewSms = useServerFn(previewSmsReminder);
  const sendSms = useServerFn(sendSmsReminder);
  const previewTask = useServerFn(previewFollowUp);
  const sendTask = useServerFn(sendFollowUp);
  const cache = useQueryClient();
  const history = useQuery({
    queryKey: ['prospect-contact-progress', lead.id, 'sms-channel'], enabled: open,
    queryFn: async () => {
      const result = await supabase.from('sms_messages').select('id,body,direction,state,occurred_at').eq('lead_id', lead.id).order('occurred_at', { ascending: false }).limit(30);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const reviewable = !lead.contact_stopped_at && reminder?.bucket === 'due' && !reminder.reason && (!reminder.task_id || isAdmin);
  async function review() {
    if (!reviewable) return;
    setBusy(true);
    try {
      if (reminder?.task_id) {
        const result = await previewTask({ data: { id: reminder.task_id } });
        setDraft({ id: reminder.task_id, body: result.body, templateId: result.templateId });
      } else {
        setDraft(await previewSms({ data: { leadId: lead.id } }));
      }
      setEdited(false);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'SMS preview unavailable'); }
    finally { setBusy(false); }
  }
  async function send() {
    if (!draft || !reviewable || busy) return;
    setBusy(true);
    try {
      if (draft.templateId) {
        const result = await sendTask({ data: { id: draft.id, templateId: draft.templateId, ...(edited ? { draft: { subject: '', body: draft.body } } : {}) } });
        toast.success(result.sent ? 'SMS submitted' : 'Nothing sent; check this follow-up');
      } else {
        await sendSms({ data: { runId: draft.id, body: draft.body } });
        toast.success('SMS submitted');
      }
      setDraft(null);
      void cache.invalidateQueries({ queryKey: ['member-reminders'] });
      void cache.invalidateQueries({ queryKey: ['follow-up'] });
      void cache.invalidateQueries({ queryKey: ['prospect-contact-progress'] });
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Nothing sent'); }
    finally { setBusy(false); }
  }
  const canStart = !lead.contact_stopped_at && !reminder && Boolean(lead.phone);
  async function startNow() {
    if (!canStart || !agreed || busy) return;
    setBusy(true);
    try {
      const agent = profile?.full_name?.trim() || 'Serving Foxes';
      const name = lead.full_name?.trim() || 'there';
      const company = lead.company?.trim() || name;
      const result = await startSms({ data: { leadId: lead.id, start: new Date().toISOString(), name, company, agent, messages: smsMessages({ name, company, agent }), consent: true, consentNote: `Customer agreed to SMS on the call with ${agent}.` } });
      toast.success(result.sentNow ? 'SMS sent — the next ones follow on the agreed days' : 'SMS scheduled');
      setAgreed(false);
      void cache.invalidateQueries({ queryKey: ['member-reminders'] });
      void cache.invalidateQueries({ queryKey: ['prospect-contact-progress'] });
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Nothing sent'); }
    finally { setBusy(false); }
  }
  return <>
    <Button size="sm" variant="outline" className="h-7 px-2 text-xs" aria-label={`Open SMS for ${lead.full_name}`} onClick={() => { setDraft(null); setOpen(true); }}><Send className="size-3.5"/>SMS</Button>
    <Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value); }}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>SMS · {lead.full_name}</DialogTitle><DialogDescription>{lead.phone ?? 'No phone number saved'}</DialogDescription></DialogHeader>
      <p className="text-sm">{lead.contact_stopped_at ? 'Contact stopped' : reminder?.reason ?? (reminder ? `Next follow-up: ${reminderTime(reminder.due_at)} UK` : 'No SMS follow-up scheduled')}</p>
      {history.error ? <p role="alert" className="text-sm text-destructive">Could not load SMS history.<Button size="sm" variant="ghost" onClick={() => void history.refetch()}>Retry</Button></p> : null}
      <div className="max-h-64 space-y-2 overflow-y-auto border-y border-border py-3">{history.isPending ? <p className="text-sm text-muted-foreground">Loading messages…</p> : !history.data?.length ? <p className="text-sm text-muted-foreground">No SMS messages yet.</p> : history.data.map(message => <div key={message.id} className="border-l-2 border-border pl-3"><p className="whitespace-pre-wrap break-words text-sm">{message.body}</p><p className="text-xs text-muted-foreground">{message.direction === 'inbound' ? 'Customer' : message.state} · {reminderTime(message.occurred_at)} UK</p></div>)}</div>
      {draft ? <><Label htmlFor={`chart-sms-${lead.id}`}>Message</Label><Textarea id={`chart-sms-${lead.id}`} rows={6} value={draft.body} disabled={busy || !canEdit} onChange={event => { setDraft({ ...draft, body: event.target.value }); setEdited(true); }}/><Button disabled={busy || !reviewable} onClick={() => void send()}><Send className="size-4"/>Confirm and send</Button></> : reviewable ? <Button disabled={busy} onClick={() => void review()}>Review SMS</Button> : canStart ? <div className="space-y-3"><label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={agreed} onChange={e => setAgreed(e.target.checked)}/>The customer agreed on the call to receive SMS</label><Button className="w-full" disabled={busy || !agreed} onClick={() => void startNow()}><Send className="size-4"/>{busy ? 'Sending…' : 'Send SMS'}</Button></div> : null}
    </DialogContent></Dialog>
  </>;
}