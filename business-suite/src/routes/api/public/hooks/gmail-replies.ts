import { createFileRoute } from "@tanstack/react-router";

import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/hooks/gmail-replies")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const apiKey = process.env["LOVABLE_API_KEY"];
        if (!apiKey) return new Response("Email not configured", { status: 500 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { syncLeadEmailReplies } = await import("@/lib/lead-email-replies.server");
        try {
          const result = await syncLeadEmailReplies(supabaseAdmin, apiKey);
          return Response.json({ ok: true, ...result });
        } catch (e) {
          console.error("Reply sync failed:", e);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
