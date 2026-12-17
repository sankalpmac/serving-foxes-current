import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { companyBrochure } from '@/lib/company-brochure';

export function CompanyBrochureAttachment({ id, checked, onChange, disabled = false, unavailable = false }: { id: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean; unavailable?: boolean }) {
  return <div className="space-y-1 border-t border-border pt-3">
    <div className="flex items-center gap-3">
      <a href={companyBrochure.url} target="_blank" rel="noopener noreferrer" aria-label="Preview Serving Foxes brochure" className="shrink-0"><img src={companyBrochure.url} alt="Serving Foxes brochure" className="h-16 w-10 rounded border border-border object-cover object-top" /></a>
      <Checkbox id={id} checked={checked && !unavailable} onCheckedChange={value => onChange(value === true)} disabled={disabled || unavailable} />
      <Label htmlFor={id}>Attach Who are Serving Foxes</Label>
    </div>
    {unavailable ? <p className="text-xs text-muted-foreground">Available after the customer replies, for 24 hours.</p> : null}
  </div>;
}