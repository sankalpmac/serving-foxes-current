import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { callResultPlan } from '@/lib/prospect-channel-results';

/** Saves the call result as a logged call, with the follow-up date and note the chosen result needs. */
export function CallResultForm({ leadId, result, onSaved }: { leadId: string; result: string; onSaved: () => void }) {
  const plan = callResultPlan(result);
  const { user, profile } = useAuth();
  const cache = useQueryClient();
  const [at, setAt] = useState(() => { const d = new Date(Date.now() + plan.defaultDays * 86400000); d.setHours(10, 0, 0, 0); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; });
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const missing = (plan.noteRequired && note.trim().length < 5) || (plan.needsDate && !at);
  async function save() {
    if (!user || missing) return;
    setBusy(true);
    try {
      const log = await supabase.from('call_logs').insert({ lead_id: leadId, caller_id: user.id, outcome: plan.outcome, notes: note.trim() || null });
      if (log.error) throw log.error;
      const followAt = plan.needsDate ? new Date(at).toISOString() : null;
      const lead = await supabase.from('leads').update({ call_status: 'called', last_call_outcome: plan.outcome, last_called_at: new Date().toISOString(), follow_up_at: followAt, follow_up_note: followAt ? note.trim() || null : null } as never).eq('id', leadId);
      if (lead.error) throw lead.error;
      await supabase.from('prospect_channel_results').insert({ lead_id: leadId, channel: 'call_script', result, source: 'member', decided_by: user.id, reason: note.trim() || null });
      if (followAt) await supabase.from('lead_events').insert({ lead_id: leadId, actor_id: user.id, actor_name: profile?.full_name ?? null, type: 'follow_up_set', detail: followAt });
      toast.success(followAt ? 'Saved — follow-up scheduled' : 'Saved');
      for (const key of ['member-reminders', 'prospect-channel-results', 'prospect-contact-progress', 'lead-timeline', 'my-leads']) void cache.invalidateQueries({ queryKey: [key] });
      onSaved();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save'); }
    finally { setBusy(false); }
  }
  return <div className="space-y-2">
    {plan.needsDate ? <div className="space-y-1"><Label htmlFor={`call-at-${leadId}`} className="text-xs">{plan.dateLabel}</Label><Input id={`call-at-${leadId}`} type="datetime-local" className="h-8 text-xs" value={at} onChange={e => setAt(e.target.value)}/></div> : null}
    <div className="space-y-1"><Label htmlFor={`call-note-${leadId}`} className="text-xs">{plan.noteRequired ? 'Brief note (required)' : 'Note'}</Label><Textarea id={`call-note-${leadId}`} rows={2} className="text-xs" value={note} maxLength={1000} onChange={e => setNote(e.target.value)} placeholder={plan.noteRequired ? 'Why they are not interested' : 'What was agreed'}/></div>
    <Button size="sm" className="h-7 w-full text-xs" disabled={busy || missing} onClick={() => void save()}>{busy ? 'Saving…' : result === 'awaiting_approval' ? 'Save & open approval follow-up' : 'Save result'}</Button>
    {plan.sendHint ? <p className="text-xs text-muted-foreground">{plan.sendHint}</p> : null}
  </div>;
}
