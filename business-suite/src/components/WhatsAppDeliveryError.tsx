import { Button } from '@/components/ui/button';
import { whatsappDeliveryError } from '@/lib/whatsapp';
export function WhatsAppDeliveryError({ error }: { error: unknown }) {
  const failure = whatsappDeliveryError(error);
  if (!failure) return null;
  return <div role="alert" className="space-y-2 text-sm text-destructive"><p>{failure.message}</p>{failure.setupUrl ? <Button asChild variant="outline" size="sm"><a href={failure.setupUrl} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>Configure currency in Meta</a></Button> : null}</div>;
}