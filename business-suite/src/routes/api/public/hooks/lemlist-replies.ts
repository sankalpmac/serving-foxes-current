import { createFileRoute } from "@tanstack/react-router";

import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/hooks/lemlist-replies")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { syncLemlistReplies } = await import("@/lib/lemlist.server");
        try {
          const result = await syncLemlistReplies(supabaseAdmin);
          return Response.json({ ok: true, ...result });
        } catch (e) {
          console.error("lemlist sync failed:", e);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
