import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createLeadEmailJob } from "@/lib/email-finder.functions";

export type FindEmailsTarget =
  | { kind: "ids"; leadIds: string[] }
  | { kind: "filters"; filters: Record<string, unknown>; label: string };

export function FindEmailsDialog({ target, onClose }: { target: FindEmailsTarget | null; onClose: () => void }) {
  const create = useServerFn(createLeadEmailJob);
  const navigate = useNavigate();
  const [autoApply, setAutoApply] = useState(true);
  const [skipNotFound, setSkipNotFound] = useState(true);
  const [limit, setLimit] = useState("1000");
  const [busy, setBusy] = useState(false);

  const start = async () => {
    if (!target) return;
    setBusy(true);
    try {
      const when = new Date().toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
      const r = await create({
        data: {
          name: target.kind === "ids" ? `${target.leadIds.length} selected leads · ${when}` : `${target.label} · ${when}`,
          leadIds: target.kind === "ids" ? target.leadIds : undefined,
          filters: target.kind === "filters" ? target.filters : undefined,
          limit: Math.min(20000, Math.max(1, Number.parseInt(limit, 10) || 1000)),
          autoApply,
          skipNotFound,
        },
      });
      if (!r.jobId) {
        toast.info("None of these leads have a website that still needs an email.");
        return;
      }
      toast.success(`Searching ${r.count} website(s) for emails`);
      onClose();
      void navigate({ to: "/email-finder", search: { job: r.jobId, autostart: "1" } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Find emails from websites</DialogTitle>
          <DialogDescription>
            {target?.kind === "ids"
              ? `Checks the websites of the ${target.leadIds.length} ticked lead(s).`
              : "Checks the websites of leads in the current view."}{" "}
            Only leads with a website are included.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {target?.kind === "filters" && (
            <div className="space-y-1.5">
              <Label>Maximum leads in this run</Label>
              <Input type="number" min={1} max={20000} value={limit} onChange={(e) => setLimit(e.target.value)} />
              <p className="text-xs text-muted-foreground">Roughly 1,000 websites take 15–30 minutes.</p>
            </div>
          )}
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={autoApply} onCheckedChange={(v) => setAutoApply(v === true)} />
            <span>
              <b>Update leads automatically</b>
              <span className="block text-xs text-muted-foreground">Off = review results first, then apply.</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={skipNotFound} onCheckedChange={(v) => setSkipNotFound(v === true)} />
            <span>
              <b>Skip websites already checked with no email</b>
            </span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button onClick={() => void start()} disabled={busy}>
              {busy && <Loader2 className="size-4 animate-spin" />} Start
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
