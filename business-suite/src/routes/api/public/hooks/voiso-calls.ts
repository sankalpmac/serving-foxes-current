import { createFileRoute } from "@tanstack/react-router";

import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/hooks/voiso-calls")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { syncVoisoCalls } = await import("@/lib/voiso-calls.server");
        try {
          const result = await syncVoisoCalls(supabaseAdmin);
          return Response.json({ ok: true, ...result });
        } catch (e) {
          console.error("Voiso call sync failed:", e);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
