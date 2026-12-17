import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { planKeep } from "@/lib/duplicates";
import { leadDeleteBlockReason } from "@/lib/lead-delete-guard";
import { cn } from "@/lib/utils";

const rpc = supabase.rpc.bind(supabase) as unknown as (n: string, a?: Record<string, unknown>) => Promise<{ data: unknown; error: Error | null }>;
const PAGE = 50;

type Group = { phone_key: string; copies: number; sample_name: string; total_groups: number; total_extra: number };
type DupLead = {
  id: string; full_name: string; email: string | null; phone: string | null; company: string | null; website: string | null;
  source: string | null; status: string; assigned_to: string | null; call_status: string; last_call_outcome: string | null;
  last_called_at: string | null; follow_up_at: string | null; created_at: string; csv_labels: string;
};

export function DuplicateLeads({ callerName, csvSourceId }: { callerName: (id: string | null) => string; csvSourceId?: string | undefined }) {
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["dup-groups", page, csvSourceId ?? "all"],
    queryFn: async () => {
      const { data, error } = await rpc("duplicate_phone_groups", { p_limit: PAGE, p_offset: page * PAGE, p_source: csvSourceId ?? null });
      if (error) throw error;
      return (data ?? []) as Group[];
    },
  });
  const groups = q.data ?? [];
  const total = Number(groups[0]?.total_groups ?? 0);
  const extra = Number(groups[0]?.total_extra ?? 0);
  const pages = Math.max(1, Math.ceil(total / PAGE));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-card p-3">
        <div className="text-sm">
          <span className="font-medium">{total.toLocaleString()}</span> phone numbers have duplicates{csvSourceId ? " in this CSV" : ""} ·{" "}
          <span className="font-medium">{extra.toLocaleString()}</span> extra copies. Same UK number in any format counts as one.
        </div>
        <Button size="sm" variant="outline" onClick={() => q.refetch()} disabled={q.isFetching}>
          <RefreshCw className={cn("mr-1 h-4 w-4", q.isFetching && "animate-spin")} /> Refresh
        </Button>
      </div>

      <div className="rounded-md border bg-card">
        {q.isLoading ? (
          <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
        ) : q.error ? (
          <div className="p-4 text-sm text-destructive">{(q.error as Error).message}</div>
        ) : groups.length === 0 ? (
          <div className="p-4 text-sm text-muted-foreground">No duplicate phone numbers.</div>
        ) : (
          groups.map((g) => (
            <div key={g.phone_key} className="border-b last:border-b-0">
              <button
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted/50"
                onClick={() => setOpen(open === g.phone_key ? null : g.phone_key)}
              >
                {open === g.phone_key ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                <span className="font-mono">0{g.phone_key}</span>
                <span className="truncate text-muted-foreground">{g.sample_name}</span>
                <span className="ml-auto rounded-full border px-2 py-0.5 text-xs">{g.copies} copies</span>
              </button>
              {open === g.phone_key && <GroupDetail phoneKey={g.phone_key} callerName={callerName} csvSourceId={csvSourceId} onDone={() => { setOpen(null); q.refetch(); }} />}
            </div>
          ))
        )}
      </div>

      {total > PAGE && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
          <span>Page {page + 1} of {pages}</span>
          <Button size="sm" variant="outline" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}

function GroupDetail({ phoneKey, callerName, csvSourceId, onDone }: { phoneKey: string; callerName: (id: string | null) => string; csvSourceId?: string | undefined; onDone: () => void }) {
  const qc = useQueryClient();
  const [keep, setKeep] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: ["dup-group", phoneKey, csvSourceId ?? "all"],
    queryFn: async () => {
      const { data, error } = await rpc("duplicate_group_leads", { p_phone_key: phoneKey });
      if (error) throw error;
      return (data ?? []) as DupLead[];
    },
  });
  const leads = q.data ?? [];
  const plan = keep ? planKeep(leads, keep) : null;

  async function apply() {
    if (!plan) return;
    setBusy(true);
    try {
      if (plan.toDelete.length) {
        const { error } = await supabase.from("leads").delete().in("id", plan.toDelete.map((l) => l.id));
        if (error) throw error;
      }
      toast.success(`Deleted ${plan.toDelete.length} duplicate${plan.toDelete.length === 1 ? "" : "s"}` +
        (plan.blocked.length ? ` · ${plan.blocked.length} protected kept` : ""));
      qc.invalidateQueries({ queryKey: ["leads"] });
      setConfirm(false);
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (q.isLoading) return <div className="px-9 pb-3 text-sm text-muted-foreground">Loading copies…</div>;
  return (
    <div className="space-y-2 px-3 pb-3">
      <div className="overflow-x-auto rounded border">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="p-2">Keep</th><th className="p-2">Name</th><th className="p-2">Phone</th><th className="p-2">Email</th>
              <th className="p-2">Company</th><th className="p-2">Website</th><th className="p-2">CSV file</th><th className="p-2">Caller</th><th className="p-2">Last outcome</th>
              <th className="p-2">Follow-up</th><th className="p-2">Added</th>
            </tr>
          </thead>
          <tbody>
            {leads.map((l) => {
              const reason = leadDeleteBlockReason(l);
              return (
                <tr key={l.id} className={cn("border-t", keep === l.id && "bg-primary/10")}>
                  <td className="p-2"><input type="radio" name={`keep-${phoneKey}`} checked={keep === l.id} onChange={() => setKeep(l.id)} aria-label={`Keep ${l.full_name}`} /></td>
                  <td className="p-2">
                    <div className="font-medium">{l.full_name}</div>
                    {reason && (
                      <span title={reason} className="mt-0.5 inline-flex items-center gap-1 rounded border border-amber-500/50 px-1.5 text-[10px] text-amber-600">
                        <ShieldCheck className="h-3 w-3" /> Protected
                      </span>
                    )}
                  </td>
                  <td className="p-2 font-mono">{l.phone}</td>
                  <td className="max-w-40 truncate p-2" title={l.email ?? ""}>{l.email || "—"}</td>
                  <td className="max-w-40 truncate p-2" title={l.company ?? ""}>{l.company || "—"}</td>
                  <td className="max-w-40 truncate p-2" title={l.website ?? ""}>{l.website || "—"}</td>
                  <td className="max-w-40 truncate p-2" title={l.csv_labels}>{l.csv_labels || "—"}</td>
                  <td className="p-2">{l.assigned_to ? callerName(l.assigned_to) : "—"}</td>
                  <td className="p-2">{l.last_call_outcome || (l.call_status === "not_called" ? "Not called" : "—")}</td>
                  <td className="p-2">{l.follow_up_at ? new Date(l.follow_up_at).toLocaleString() : "—"}</td>
                  <td className="p-2">{new Date(l.created_at).toLocaleDateString()}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {plan ? `${plan.toDelete.length} will be deleted${plan.blocked.length ? `, ${plan.blocked.length} protected will stay` : ""}.` : "Pick the copy to keep."}
        </span>
        <Button size="sm" disabled={!plan || (plan.toDelete.length === 0)} onClick={() => setConfirm(true)}>Keep selected, delete others</Button>
      </div>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {plan?.toDelete.length} duplicate{plan?.toDelete.length === 1 ? "" : "s"}?</DialogTitle>
            <DialogDescription>
              Their call history and timeline will be lost. This can't be undone.
              {plan?.blocked.length ? ` ${plan.blocked.length} protected lead(s) can't be deleted and will stay.` : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(false)} disabled={busy}>Cancel</Button>
            <Button variant="destructive" onClick={apply} disabled={busy}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Delete duplicates</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
