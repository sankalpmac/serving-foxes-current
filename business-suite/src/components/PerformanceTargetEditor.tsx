import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Target, Save } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { canManagePerformance } from "@/lib/roles";

export function PerformanceTargetEditor({ member }: { member: string | null }) {
  const { role } = useAuth();
  const allowed = canManagePerformance(role);
  const cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const [teamDraft, setTeamDraft] = useState("10");
  const [memberDraft, setMemberDraft] = useState("");
  const targets = useQuery({
    queryKey: ["performance-targets"],
    enabled: allowed,
    queryFn: async () => {
      const { data, error } = await supabase.from("performance_targets").select("id, user_id, daily_interested");
      if (error) throw error;
      return data ?? [];
    },
  });
  const save = useMutation({
    mutationFn: async ({ userId, value }: { userId: string | null; value: string }) => {
      if (!allowed) throw new Error("Not permitted");
      const trimmed = value.trim();
      if (userId && trimmed === "") {
        const { error } = await supabase.from("performance_targets").delete().eq("user_id", userId);
        if (error) throw error;
        return;
      }
      const n = Number(trimmed);
      if (!Number.isInteger(n) || n < 0) throw new Error("Enter a whole number");
      const existing = targets.data?.find(row => row.user_id === userId);
      const { error } = existing
        ? await supabase.from("performance_targets").update({ daily_interested: n, updated_at: new Date().toISOString() }).eq("id", existing.id)
        : await supabase.from("performance_targets").insert({ user_id: userId, daily_interested: n });
      if (error) throw error;
    },
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ["performance-targets"] });
      void cache.invalidateQueries({ queryKey: ["member-performance"] });
      toast.success("Target saved");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  if (!allowed) return null;
  return <>
    <Button variant="outline" disabled={targets.isPending || Boolean(targets.error)} onClick={() => {
      setTeamDraft(String(targets.data?.find(row => row.user_id === null)?.daily_interested ?? 10));
      setMemberDraft(String(targets.data?.find(row => row.user_id === member)?.daily_interested ?? ""));
      setOpen(true);
    }}><Target className="size-4" /> Performance targets</Button>
    {targets.error ? <span role="alert" className="text-sm text-destructive">Could not load targets.</span> : null}
    <Dialog open={open && allowed} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>Daily interested-call targets</DialogTitle></DialogHeader>
      <div className="space-y-4">
        <div className="space-y-2"><Label htmlFor="performance-team-target">Team target</Label><div className="flex items-center gap-2"><Input id="performance-team-target" type="number" min={0} step={1} value={teamDraft} onChange={e => setTeamDraft(e.target.value)} /><Button variant="outline" size="icon" aria-label="Save team target" disabled={save.isPending} onClick={() => save.mutate({ userId: null, value: teamDraft })}><Save className="size-4" /></Button></div></div>
        {member ? <div className="space-y-2"><Label htmlFor="performance-member-target">Selected member target</Label><div className="flex items-center gap-2"><Input id="performance-member-target" type="number" min={0} step={1} value={memberDraft} onChange={e => setMemberDraft(e.target.value)} /><Button variant="outline" size="icon" aria-label="Save member target" disabled={save.isPending} onClick={() => save.mutate({ userId: member, value: memberDraft })}><Save className="size-4" /></Button></div></div> : null}
      </div>
    </DialogContent></Dialog>
  </>;
}