import { createFileRoute } from "@tanstack/react-router";

import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/hooks/attendance-check")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { runAttendanceCheck } = await import("@/lib/attendance-check.server");
        try {
          const result = await runAttendanceCheck(supabaseAdmin, process.env["LOVABLE_API_KEY"]);
          return Response.json({ ok: true, ...result });
        } catch (e) {
          console.error("Attendance check failed:", e);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
