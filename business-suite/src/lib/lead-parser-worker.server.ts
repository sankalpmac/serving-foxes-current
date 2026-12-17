import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import { parserScore } from "./lead-parser";

const claimedSchema = z.object({
  status: z.string(),
  rows: z.array(z.object({ id: z.string().uuid(), name: z.string(), phone: z.string(), email: z.string(), website: z.string() })).max(50),
});
const resultSchema = z.object({
  phone_e164: z.string().nullable().optional(), phone_type: z.string().nullable().optional(),
  ch_status: z.string().nullable().optional(), ch_number: z.string().nullable().optional(),
  score: z.union([z.number(), z.string()]).nullable().optional(),
  route: z.string().nullable().optional(), reason: z.string().nullable().optional(),
});

/** One durable lease, one bounded parser call, one atomic result commit. Never sends messages. */
export async function processParserBatch(db: SupabaseClient<Database>, token: string | undefined) {
  const lease = crypto.randomUUID();
  const claim = await db.rpc("parser_claim_batch", { p_lease: lease });
  if (claim.error) throw new Error("Could not claim parser work");
  const batch = claimedSchema.parse(claim.data);
  if (batch.status !== "running" || batch.rows.length === 0) return { status: batch.status, checked: 0 };
  let pause = false;
  try {
    if (!token) { pause = true; throw new Error("Parser access key is missing"); }
    const response = await fetch("https://serving-foxes-lead-parser.onrender.com/api/ingest", {
      method: "POST", headers: { "x-ingest-token": token, "Content-Type": "application/json" },
      body: JSON.stringify({ leads: batch.rows.map(({ id: _id, ...lead }) => ({ ...lead, country: "GB" })) }),
      signal: AbortSignal.timeout(600_000),
    });
    if (!response.ok) {
      pause = [401, 402, 403, 429].includes(response.status);
      throw new Error(`Parser returned HTTP ${response.status}`);
    }
    const parsed = z.object({ results: z.array(resultSchema) }).safeParse(await response.json());
    if (!parsed.success || parsed.data.results.length !== batch.rows.length) {
      pause = true; throw new Error("Parser returned an incomplete batch; nothing from this batch was saved");
    }
    const results = batch.rows.map((lead, index) => {
      const result = parsed.data.results[index];
      if (!result) throw new Error("Missing parser result");
      return { lead_id: lead.id, phone_e164: result.phone_e164 ?? null, phone_type: result.phone_type ?? null,
        ch_status: result.ch_status ?? null, ch_number: result.ch_number ?? null,
        score: parserScore(result.score), route: result.route ?? null, reason: result.reason ?? null };
    });
    const saved = await db.rpc("parser_complete_batch", { p_lease: lease, p_results: results });
    if (saved.error) throw new Error("Parser results could not be saved; batch remains resumable");
    return { status: "running", checked: saved.data };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Parser request failed";
    const failed = await db.rpc("parser_fail_batch", { p_lease: lease, p_error: message, p_pause: pause });
    if (failed.error) throw new Error("Could not record parser pause; the lease will expire safely");
    return { status: pause ? "paused" : "retry", checked: 0, error: message };
  }
}