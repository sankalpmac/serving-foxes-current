import { energyFooterImageUrl } from '@/lib/energy-email-footer';

export function EnergyEmailFooter({ kind }: { kind: string }) {
  if (kind !== 'energy') return null;
  return <img src={energyFooterImageUrl} alt="Energy Ombudsman" width={280} height={150} className="mt-3 h-auto max-w-full" />;
}