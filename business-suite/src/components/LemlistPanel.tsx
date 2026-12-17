import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, MailCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { checkLemlistNow } from "@/lib/lemlist.functions";

/** Admin view of the lemlist link: when it last checked, how many replies came in, and a manual check. */
export function LemlistPanel() {
  const queryClient = useQueryClient();
  const check = useServerFn(checkLemlistNow);
  const [checking, setChecking] = useState(false);
  const { data } = useQuery({
    queryKey: ["lemlist-status"],
    queryFn: async () => {
      const [{ data: state }, { count: replies }, { count: created }, { count: unread }] = await Promise.all([
        supabase.from("lemlist_sync_state").select("last_checked_at, last_error").eq("id", "main").maybeSingle(),
        supabase.from("lemlist_replies").select("id", { count: "exact", head: true }),
        supabase.from("lemlist_replies").select("id", { count: "exact", head: true }).eq("created_new_lead", true),
        supabase.from("lemlist_replies").select("id", { count: "exact", head: true }).is("seen_at", null),
      ]);
      return { state, replies: replies ?? 0, created: created ?? 0, unread: unread ?? 0 };
    },
  });

  return (
    <div className="surface-panel flex flex-wrap items-center gap-3 p-4 text-sm">
      <div className="min-w-0 flex-1">
        <p className="font-medium">lemlist campaign replies</p>
        <p className="text-muted-foreground">
          {data
            ? `${data.replies} repl${data.replies === 1 ? "y" : "ies"} in the CMS · ${data.unread} unread · ${data.created} new lead${data.created === 1 ? "" : "s"} added (tag "lemlist")`
            : "Checking…"}
        </p>
        <p className="text-xs text-muted-foreground">
          {data?.state?.last_checked_at
            ? `Last checked ${new Date(data.state.last_checked_at).toLocaleString()}`
            : "Not checked yet"}
          {" · checked automatically every 5 minutes"}
        </p>
        {data?.state?.last_error ? <p className="mt-1 text-xs text-destructive">Last check failed: {data.state.last_error}</p> : null}
      </div>
      <Button
        variant="outline"
        size="sm"
        disabled={checking}
        onClick={async () => {
          setChecking(true);
          try {
            const r = await check();
            toast.success(r.replies ? `${r.replies} new lemlist repl${r.replies === 1 ? "y" : "ies"} added` : "No new lemlist replies");
            void queryClient.invalidateQueries({ queryKey: ["lemlist-status"] });
            void queryClient.invalidateQueries({ queryKey: ["leads"] });
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Could not check lemlist");
            void queryClient.invalidateQueries({ queryKey: ["lemlist-status"] });
          } finally {
            setChecking(false);
          }
        }}
      >
        {checking ? <Loader2 className="size-4 animate-spin" /> : <MailCheck className="size-4" />} Check lemlist now
      </Button>
    </div>
  );
}
