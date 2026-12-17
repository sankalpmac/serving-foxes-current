import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Label } from './ui/label';
import type { Reminder } from '@/lib/member-reminders';

export function EscalateFollowUp({ lead }: { lead: Reminder['lead'] }) {
  const { isAdmin } = useAuth();
  const [open, setOpen] = useState(false);
  const [member, setMember] = useState('');
  const [confirmOverride, setConfirmOverride] = useState(false);
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const members = useQuery({
    queryKey: ['follow-up-escalation-members'], enabled: isAdmin && open,
    queryFn: async () => {
      const rows: { id: string; full_name: string | null; email: string }[] = [];
      let after: string | undefined;
      for (;;) {
        let request = supabase.from('profiles').select('id,full_name,email').eq('status', 'approved').order('id').limit(500);
        if (after) request = request.gt('id', after);
        const result = await request;
        if (result.error) throw result.error;
        rows.push(...result.data);
        const last = result.data.at(-1);
        if (result.data.length < 500 || !last) break;
        after = last.id;
      }
      return rows.filter(row => row.id !== lead.assigned_to).sort((a,b) => (a.full_name || a.email).localeCompare(b.full_name || b.email));
    },
  });
  if (!isAdmin) return null;
  const move = async (override: boolean) => {
    if (!member || busy) return;
    setBusy(true);
    try {
      const result = await supabase.rpc('assign_leads', { p_ids: [lead.id], p_member: member, p_override: override });
      if (result.error) throw result.error;
      const data = result.data as { moved: number; locked: string[] };
      if (data.locked.length) { setConfirmOverride(true); return; }
      if (data.moved !== 1) { toast.error('The assignment has already changed. Refresh and try again.'); return; }
      const recipient=members.data?.find(person=>person.id===member);
      toast.success(`Whole prospect card transferred to ${recipient?.full_name||recipient?.email||'the selected member'}.`);
      setOpen(false);
      await qc.invalidateQueries();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not escalate this follow-up.'); }
    finally { setBusy(false); }
  };
  return <><Button size="sm" variant="outline" onClick={() => { setMember(''); setConfirmOverride(false); setOpen(true); }}><ArrowUpRight className="size-3.5"/>Escalate</Button>
    <Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value); }}><DialogContent><DialogHeader><DialogTitle>Transfer prospect card</DialogTitle><DialogDescription>{lead.full_name} — the whole card, all follow-up channels, dates, notes and history move to the selected member, not just one follow-up.</DialogDescription></DialogHeader>
      {confirmOverride ? <><p className="text-sm">This prospect has a dated follow-up waiting. Move anyway? The prospect and their follow-ups will transfer together.</p><div className="flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={busy} onClick={() => setConfirmOverride(false)}>Go back</Button><Button disabled={busy} onClick={() => void move(true)}>Move anyway</Button></div></> : <>
        <Label>Assign to</Label><Select value={member} onValueChange={setMember} disabled={busy}><SelectTrigger aria-label="Assign follow-up to"><SelectValue placeholder="Choose a member"/></SelectTrigger><SelectContent>{members.data?.map(person => <SelectItem key={person.id} value={person.id}>{person.full_name || person.email}</SelectItem>)}</SelectContent></Select>
        {members.error ? <p role="alert" className="text-sm text-destructive">Could not load members. Try again.</p> : null}
        <Button disabled={!member || busy || members.isPending} onClick={() => void move(false)}><ArrowUpRight className="size-4"/>Transfer whole card</Button>
      </>}
    </DialogContent></Dialog></>;
}