import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { QUICK_PICKS, quickPickDate, toLocalInput } from "@/lib/followups";

export function FollowUpPicker({
  value,
  onChange,
  note,
  onNoteChange,
  within24h = false,
}: {
  value: string;
  onChange: (v: string) => void;
  note: string;
  onNoteChange: (v: string) => void;
  /** When true, only dates within the next 24 hours may be chosen. */
  within24h?: boolean;
}) {
  const max = within24h ? toLocalInput(new Date(Date.now() + 24 * 60 * 60 * 1000)) : undefined;
  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <Label className="text-xs">Follow up on</Label>
      <div className="flex flex-wrap gap-1.5">
        {QUICK_PICKS.filter((p) => !within24h || p.days <= 1).map((p) => {
          const v = toLocalInput(quickPickDate(p.days));
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => onChange(v)}
              className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                value === v
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border text-muted-foreground hover:bg-muted"
              }`}
            >
              {p.label}
            </button>
          );
        })}
        {value ? (
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onChange("")}>
            No follow-up
          </Button>
        ) : null}
      </div>
      <Input type="datetime-local" value={value} max={max} onChange={(e) => onChange(e.target.value)} />
      {within24h ? (
        <p className="text-xs text-muted-foreground">
          Without a confirmation, a call or active talks, follow-ups can only be moved within the next 24 hours.
        </p>
      ) : null}
      {value ? (
        <Input
          placeholder="What to follow up about (optional)"
          value={note}
          onChange={(e) => onNoteChange(e.target.value)}
        />
      ) : null}
    </div>
  );
}
