import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/hooks/lead-parser")({
  server: { handlers: { POST: async ({ request }) => {
    const failure = await authenticateCronRequest(request);
    if (failure) return failure;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { processParserBatch } = await import("@/lib/lead-parser-worker.server");
    try {
      return Response.json(await processParserBatch(supabaseAdmin, process.env["LEAD_PARSER_INGEST_TOKEN"]), { headers: { "Cache-Control": "no-store" } });
    } catch {
      return Response.json({ status: "error", checked: 0, error: "Lead checking could not complete this batch" }, { status: 502 });
    }
  } } },
});