import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, MessageSquareOff } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { conversationClosed } from '@/lib/followups';

export function FinishProspectConversation({ leadId, outcome }: { leadId: string; outcome: string | null }) {
  const [result, setResult] = useState<'win' | 'closed' | null>(null);
  const [note, setNote] = useState('');
  const cache = useQueryClient();
  const save = useMutation({ mutationFn: async () => {
    if (!result) return;
    const response = await supabase.rpc('finish_prospect_conversation', { p_lead: leadId, p_won: result === 'win', p_note: note.trim() });
    if (response.error) throw response.error;
  }, onSuccess: () => { toast.success(result === 'win' ? 'Win recorded' : 'Conversation closed'); setResult(null); setNote(''); void cache.invalidateQueries(); }, onError: error => toast.error(error.message) });
  if (conversationClosed(outcome)) return null;
  return <><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => { setNote(''); setResult('win'); }}><CheckCircle2 className="size-4"/>Record win</Button><Button size="sm" variant="outline" onClick={() => { setNote(''); setResult('closed'); }}><MessageSquareOff className="size-4"/>Close conversation</Button></div>
    <Dialog open={Boolean(result)} onOpenChange={open => { if (!open && !save.isPending) setResult(null); }}><DialogContent><DialogHeader><DialogTitle>{result === 'win' ? 'Record this prospect as won?' : 'Customer asked to close this conversation?'}</DialogTitle></DialogHeader><Label htmlFor={`conversation-note-${leadId}`}>Notes (optional)</Label><Textarea id={`conversation-note-${leadId}`} maxLength={1000} value={note} disabled={save.isPending} onChange={event => setNote(event.target.value)}/><DialogFooter><Button variant="outline" disabled={save.isPending} onClick={() => setResult(null)}>Cancel</Button><Button disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : result === 'win' ? 'Confirm win' : 'Confirm closure'}</Button></DialogFooter></DialogContent></Dialog>
  </>;
}