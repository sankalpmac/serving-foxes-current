import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { FollowUpPicker } from "@/components/FollowUpPicker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { BUCKET_CLASS, BUCKET_LABEL, followUpBucket, formatFollowUp, toLocalInput } from "@/lib/followups";

/** Shows and edits a lead's follow-up date inside the lead side panel. */
export function FollowUpSection({ leadId }: { leadId: string }) {
  const { user, profile, isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const call=useQuery({queryKey:['prospect-call-allowed',leadId],refetchInterval:30000,queryFn:async()=>{const r=await supabase.rpc('lead_call_allowed',{p_lead:leadId});if(r.error)throw r.error;return r.data;}});
  const engaged=useQuery({queryKey:['lead-follow-up-engaged',leadId],queryFn:async()=>{const r=await supabase.rpc('lead_follow_up_engaged',{p_lead:leadId});if(r.error)throw r.error;return r.data as boolean;}});
  const within24h = !isAdmin && engaged.data === false;

  const { data } = useQuery({
    queryKey: ["lead-follow-up", leadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("leads")
        .select("follow_up_at, follow_up_note, follow_up_attempts")
        .eq("id", leadId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    setEditing(false);
  }, [leadId]);

  const save = useMutation({
    mutationFn: async (next: string) => {
      if (!next) throw new Error("Choose the next follow-up date.");
      const allowed=await supabase.rpc('lead_call_allowed',{p_lead:leadId});
      if(allowed.error||!allowed.data)throw new Error('Calling is paused pending approval.');
      const at = new Date(next).toISOString();
      const { error } = await supabase
        .from("leads")
        .update({ follow_up_at: at, follow_up_note: at ? note.trim() || null : null } as never)
        .eq("id", leadId);
      if (error) throw error;
      if (user) {
        await supabase.from("lead_events").insert({
          lead_id: leadId,
          actor_id: user.id,
          actor_name: profile?.full_name ?? profile?.email ?? null,
          type: at ? "follow_up_set" : "follow_up_done",
          detail: at,
        });
      }
    },
    onSuccess: (_d, next) => {
      toast.success(next ? "Follow-up saved" : "Follow-up cleared");
      setEditing(false);
      for (const key of ["lead-follow-up", "reminder-lead", "member-reminders", "lead-timeline", "my-leads", "my-followups-due", "leads", "member-performance", "member-followup-leads", "performance-schedule-prospects", "performance-records"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const at = data?.follow_up_at ?? null;
  const bucket = followUpBucket(at);

  return (
    <div className="space-y-2 rounded-lg border border-border bg-card/50 p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">Follow-up</span>
        {!editing ? (
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={!call.data}
              onClick={() => {
                setValue(toLocalInput(at));
                setNote(data?.follow_up_note ?? "");
                setEditing(true);
              }}
            >
              {at ? "Change" : "Set follow-up"}
            </Button>
          </div>
        ) : null}
      </div>
      {editing ? (
        <div className="space-y-2">
          <FollowUpPicker value={value} onChange={setValue} note={note} onNoteChange={setNote} within24h={within24h} />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={save.isPending} onClick={() => save.mutate(value)}>
              Save
            </Button>
          </div>
        </div>
      ) : at ? (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge className={BUCKET_CLASS[bucket]}>{BUCKET_LABEL[bucket]}</Badge>
            <span className="font-medium">{formatFollowUp(at)}</span>
          </div>
          {data?.follow_up_note ? <p className="text-muted-foreground">{data.follow_up_note}</p> : null}
        </div>
      ) : (
        <p className="text-muted-foreground">No follow-up scheduled.</p>
      )}
    </div>
  );
}
