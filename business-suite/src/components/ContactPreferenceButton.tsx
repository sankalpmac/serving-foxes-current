import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ShieldOff } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';

export function ContactPreferenceButton({ leadId, onStopped }: { leadId: string; onStopped?: () => void }) {
  const [open, setOpen] = useState(false);
  const [channel, setChannel] = useState('call');
  const [reason, setReason] = useState('');
  const cache = useQueryClient();
  const stop = useMutation({ mutationFn: async () => {
    const result = await supabase.rpc('record_contact_opt_out', { p_lead: leadId, p_channel: channel, p_reason: reason });
    if (result.error) throw result.error;
  }, onSuccess: () => { setOpen(false); toast.success('Contact stopped across all channels'); void cache.invalidateQueries(); onStopped?.(); }, onError: e => toast.error(e.message) });
  return <><Button variant="outline" size="sm" onClick={() => setOpen(true)}><ShieldOff />Record opt-out</Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>Customer requested no further contact</DialogTitle></DialogHeader>
      <Label>Received through</Label><Select value={channel} onValueChange={setChannel}><SelectTrigger aria-label="Opt-out channel"><SelectValue /></SelectTrigger><SelectContent>{['call','sms','whatsapp','email'].map(v => <SelectItem key={v} value={v}>{v === 'sms' ? 'SMS' : v === 'whatsapp' ? 'WhatsApp' : v === 'email' ? 'Email' : 'Phone call'}</SelectItem>)}</SelectContent></Select>
      <Label htmlFor="opt-out-reason">Customer’s request</Label><Textarea id="opt-out-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={2000} />
      <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button variant="destructive" disabled={reason.trim().length < 3 || stop.isPending} onClick={() => stop.mutate()}><ShieldOff />Stop all contact</Button></DialogFooter>
    </DialogContent></Dialog></>;
}