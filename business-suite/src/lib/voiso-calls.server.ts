import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { cdrToRow, type VoisoCdr } from "@/lib/voiso-calls";

type Admin = SupabaseClient<Database>;

const PAGE_SIZE = 1000;
const MAX_PAGES = 30;
// Re-read recent calls so late Voiso updates are picked up, and re-credit the last
// two days because members often log the outcome a little after the call ends.
const OVERLAP_MS = 3 * 60 * 60 * 1000;
const REATTRIBUTE_MS = 48 * 60 * 60 * 1000;

function voisoConfig() {
  const domain = process.env["VOISO_DOMAIN"];
  const apiKey = process.env["VOISO_API_KEY"];
  if (!domain || !apiKey) throw new Error("The phone system is not configured yet.");
  const base = (domain.startsWith("http") ? domain : `https://${domain}`).replace(/\/+$/, "");
  return { base, apiKey };
}

async function fetchCdrPage(since: string | null, cursor: string | null) {
  const { base, apiKey } = voisoConfig();
  const q = new URLSearchParams({ type: "call", limit: String(PAGE_SIZE) });
  if (since) q.set("started_at[gte]", since);
  if (cursor) q.set("cursor", cursor);
  const res = await fetch(`${base}/api/v4/reporting/cdrs?${q.toString()}`, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
  });
  if (!res.ok) {
    const body = await res.text();
    console.error(`Voiso CDR request failed [${res.status}]: ${body}`);
    throw new Error(`Voiso call records request failed [${res.status}]: ${body.slice(0, 300)}`);
  }
  const json = (await res.json()) as { cdrs?: VoisoCdr[]; metadata?: { next_cursor?: string | null } };
  return { cdrs: json.cdrs ?? [], next: json.metadata?.next_cursor ?? null };
}

/** Pulls new Voiso call records and credits each one to a member. */
export async function syncVoisoCalls(admin: Admin, opts: { recreditAll?: boolean } = {}) {
  const { data: state } = await admin.from("voiso_sync_state").select("*").eq("id", "main").maybeSingle();
  const nowIso = new Date().toISOString();
  const since = state?.last_started_at
    ? new Date(new Date(state.last_started_at).getTime() - OVERLAP_MS).toISOString()
    : null;
  try {
    let cursor: string | null = null;
    let pages = 0;
    let fetched = 0;
    let newest = state?.last_started_at ?? null;
    do {
      const page = await fetchCdrPage(since, cursor);
      const rows = page.cdrs.filter((c) => c?.id && c.started_at).map(cdrToRow);
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await admin.from("voiso_calls").upsert(rows.slice(i, i + 500), { onConflict: "id" });
        if (error) throw new Error(`Could not save call records: ${error.message}`);
      }
      for (const r of rows) if (!newest || r.started_at > newest) newest = r.started_at;
      fetched += rows.length;
      cursor = page.next && page.cdrs.length === PAGE_SIZE ? page.next : null;
      pages++;
    } while (cursor && pages < MAX_PAGES);

    const recreditFrom = opts.recreditAll || !since
      ? "1970-01-01T00:00:00Z"
      : new Date(Math.min(new Date(since).getTime(), Date.now() - REATTRIBUTE_MS)).toISOString();
    const { data: credited, error: attrError } = await admin.rpc("voiso_attribute_calls", { p_since: recreditFrom });
    if (attrError) throw new Error(`Could not credit calls to members: ${attrError.message}`);

    await admin.from("voiso_sync_state").upsert({
      id: "main",
      last_started_at: newest,
      last_checked_at: nowIso,
      last_error: cursor ? `Stopped after ${MAX_PAGES} pages; the rest comes in on the next check.` : null,
      calls_synced: (state?.calls_synced ?? 0) + fetched,
      updated_at: nowIso,
    });
    return { fetched, credited: credited ?? 0, more: Boolean(cursor) };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await admin.from("voiso_sync_state").upsert({
      id: "main",
      last_started_at: state?.last_started_at ?? null,
      last_checked_at: nowIso,
      last_error: message.slice(0, 500),
      calls_synced: state?.calls_synced ?? 0,
      updated_at: nowIso,
    });
    throw e;
  }
}
