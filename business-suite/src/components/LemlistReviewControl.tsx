import { ThumbsDown, ThumbsUp, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LemlistReview } from "@/lib/lemlist-review";

export function LemlistReviewControl({ name, value, disabled, onChange }: {
  name: string;
  value: LemlistReview;
  disabled: boolean;
  onChange: (value: LemlistReview) => void;
}) {
  return (
    <div className="flex min-w-36 items-center gap-1">
      <Button size="icon" variant={value === "positive" ? "secondary" : "ghost"}
        className={value === "positive" ? "size-7 text-success" : "size-7"}
        title="Mark positive" aria-label={`Mark ${name} positive`} aria-pressed={value === "positive"}
        disabled={disabled} onClick={() => onChange("positive")}><ThumbsUp className="size-3.5" /></Button>
      <Button size="icon" variant={value === "negative" ? "secondary" : "ghost"}
        className={value === "negative" ? "size-7 text-destructive" : "size-7"}
        title="Mark negative" aria-label={`Mark ${name} negative`} aria-pressed={value === "negative"}
        disabled={disabled} onClick={() => onChange("negative")}><ThumbsDown className="size-3.5" /></Button>
      <span className="text-xs capitalize">{value ?? "Unreviewed"}</span>
      {value ? <Button size="icon" variant="ghost" className="size-7" title="Clear review"
        aria-label={`Clear review for ${name}`} disabled={disabled} onClick={() => onChange(null)}>
        <RotateCcw className="size-3" /></Button> : null}
    </div>
  );
}