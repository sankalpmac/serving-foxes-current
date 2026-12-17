import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CONTACT_ROLES, TEMPLATE_SERVICES, selectedWording, type WordingKind } from "@/lib/template-wording";

export function TemplateWordingFields({ id, subject, body, disabled, onChange }: {
  id: string; subject: string; body: string; disabled: boolean;
  onChange: (kind: WordingKind, value: string) => void;
}) {
  return <div className="grid min-w-0 gap-3 sm:grid-cols-2">
    {([{ kind: "role", label: "Contact role", options: CONTACT_ROLES },
      { kind: "service", label: "Service", options: TEMPLATE_SERVICES }] as const).map(({ kind, label, options }) =>
      <div key={kind} className="min-w-0 space-y-1.5">
        <Label htmlFor={`${id}-${kind}`}>{label}</Label>
        <Select disabled={disabled} value={selectedWording(`${body}\n${subject}`, kind)} onValueChange={value => onChange(kind, value)}>
          <SelectTrigger id={`${id}-${kind}`}><SelectValue placeholder={`Select ${label.toLowerCase()}`} /></SelectTrigger>
          <SelectContent>{options.map(value => <SelectItem key={value} value={value}>{value.charAt(0).toUpperCase() + value.slice(1)}</SelectItem>)}</SelectContent>
        </Select>
      </div>)}
  </div>;
}