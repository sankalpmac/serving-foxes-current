import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ParserResult } from "./lead-parser";

const leadSchema = z.object({
  name: z.string().max(500), number: z.string().max(50).optional(), email: z.string().max(500).optional(),
  phone: z.string().max(100).optional(), website: z.string().max(1000).optional(), country: z.string().max(100).optional(),
});

/** Sends up to 50 CSV rows to the Lead Parser. Managers only; the token never leaves the server. */
export const parseLeadsChunk = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ leads: z.array(leadSchema).min(1).max(50) }).parse(d))
  .handler(async ({ data, context }): Promise<{ results: ParserResult[] } | { error: string }> => {
    const { data: ok } = await context.supabase.rpc("is_manager", { _user_id: context.userId } as never);
    if (!ok) return { error: "Only Admin or Team Leaders can import CSV files." };
    const token = process.env["LEAD_PARSER_INGEST_TOKEN"];
    if (!token) return { error: "The Lead Parser isn't connected yet (its access key is missing)." };
    try {
      const res = await fetch("https://serving-foxes-lead-parser.onrender.com/api/ingest", {
        method: "POST",
        headers: { "x-ingest-token": token, "Content-Type": "application/json" },
        body: JSON.stringify({ leads: data.leads }),
        signal: AbortSignal.timeout(150_000),
      });
      if (!res.ok) {
        console.error("Lead parser HTTP", res.status, (await res.text()).slice(0, 300));
        return { error: `The Lead Parser returned an error (${res.status}).` };
      }
      const body = (await res.json()) as { results?: ParserResult[] };
      if (!Array.isArray(body.results) || body.results.length !== data.leads.length)
        return { error: "The Lead Parser sent back an unexpected answer." };
      return { results: body.results };
    } catch (e) {
      console.error("Lead parser unreachable", e);
      return { error: "The Lead Parser could not be reached." };
    }
  });
