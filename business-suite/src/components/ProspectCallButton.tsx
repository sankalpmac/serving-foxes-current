import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Phone } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { startCall, getAgentStatus } from '@/lib/voiso.functions';

/** Starts a Voiso call straight away and opens the Voiso panel in a new tab. */
export function ProspectCallButton({ leadId, name, disabled, title }: { leadId: string; name: string; disabled?: boolean | undefined; title?: string | undefined }) {
  const [busy, setBusy] = useState(false);
  const call = useServerFn(startCall);
  const statusFn = useServerFn(getAgentStatus);
  const status = useQuery({ queryKey: ['company-call-status'], queryFn: () => statusFn(), staleTime: 60000 });
  return <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={disabled || busy} title={title} aria-label={`Call ${name}`} onClick={async () => {
    if (status.data?.panelUrl) window.open(status.data.panelUrl, 'servingfoxes-voiso');
    setBusy(true);
    try { await call({ data: { leadId } }); toast.success('Calling — answer in Voiso'); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not call'); }
    finally { setBusy(false); }
  }}><Phone className="size-3.5" />{busy ? 'Calling…' : 'Call'}</Button>;
}
