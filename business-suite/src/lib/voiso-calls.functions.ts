import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { syncVoisoCalls } from "@/lib/voiso-calls.server";

/** Admin only: pulls the latest Voiso call records now and re-credits every call to members. */
export const syncVoisoCallsNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("Only admins can do this.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return syncVoisoCalls(supabaseAdmin, { recreditAll: true });
  });
