import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { addWarmFlowLead } from '@/lib/companies-house.functions';
import { emptyWarmFlowLead, warmFlowLeadSchema } from '@/lib/warm-flow';

export function AddWarmFlowLead() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ ...emptyWarmFlowLead });
  const save = useServerFn(addWarmFlowLead);
  const cache = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => save({ data: warmFlowLeadSchema.parse(draft) }),
    onSuccess: () => {
      void cache.invalidateQueries({ predicate: q => String(q.queryKey[0]).startsWith('ch-') || ['leads', 'csv-sources', 'member-performance'].includes(String(q.queryKey[0])) });
      toast.success('Lead added to Warm Flow');
      setDraft({ ...emptyWarmFlowLead });
      setOpen(false);
    },
    onError: e => toast.error(e.message),
  });
  return <>
    <Button size="sm" onClick={() => { mutation.reset(); setOpen(true); }}><Plus />Add lead</Button>
    <Dialog open={open} onOpenChange={v => { if (!mutation.isPending) setOpen(v); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add Warm Flow lead</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={e => { e.preventDefault(); mutation.mutate(); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            {([
              ['company_name', 'Company name', 'text', true],
              ['full_name', 'Contact name', 'text', true],
              ['phone', 'Phone', 'tel', true],
              ['email', 'Email', 'email', false],
              ['website', 'Website', 'url', false],
              ['company_number', 'Company number (optional)', 'text', false],
            ] as const).map(([key, label, type, required]) => <div key={key} className="space-y-1.5">
              <Label htmlFor={`warm-flow-${key}`}>{label}{required ? ' *' : ''}</Label>
              <Input id={`warm-flow-${key}`} type={type} required={required} value={draft[key]} disabled={mutation.isPending} onChange={e => setDraft(p => ({ ...p, [key]: e.target.value }))} />
            </div>)}
          </div>
          <div className="space-y-1.5"><Label htmlFor="warm-flow-notes">Notes</Label><Textarea id="warm-flow-notes" value={draft.notes} disabled={mutation.isPending} onChange={e => setDraft(p => ({ ...p, notes: e.target.value }))} /></div>
          {mutation.error ? <p role="alert" className="text-sm text-destructive">{mutation.error.message}</p> : null}
          <DialogFooter><Button type="button" variant="outline" disabled={mutation.isPending} onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Saving…' : 'Save lead'}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}