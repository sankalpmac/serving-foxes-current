import { supabase } from "@/integrations/supabase/client";
import { readArchivedInclusiveBackupPage } from "./backup.functions";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

const PAGE = 1000;

/**
 * Reads every row of a table for backups using keyset pagination
 * (WHERE key > last ORDER BY key), so each page stays fast even on
 * hundreds of thousands of rows. Offset pagination times out at depth.
 * `keys` must be a unique ordering: one primary key column, or two for
 * composite keys (e.g. csv_source_leads: lead_id, source_id).
 */
export async function fetchAllRows(table: string, keys: [string] | [string, string], onPage: (n: number) => void): Promise<Row[]> {
  const out: Row[] = [];
  let last: Row | null = null;
  const page = (after: Row | null) => {
    let q = supabase.from(table as never).select("*");
    for (const k of keys) q = q.order(k as never, { ascending: true });
    if (after) {
      const [a, b] = keys;
      q = b
        ? q.or(`${a}.gt.${after[a]},and(${a}.eq.${after[a]},${b}.gt.${after[b]})`)
        : q.gt(a as never, after[a] as never);
    }
    return q.limit(PAGE);
  };
  for (;;) {
    let rows: Row[] = [];
    for (let attempt = 0; ; attempt++) {
      const { data, error } = table === "leads" || table === "csv_source_leads" || table === "email_list_members"
        ? await readArchivedInclusiveBackupPage({ data: { table, after: last ? Object.fromEntries(keys.map(key => [key, String(last[key])])) : null } })
          .then(data => ({ data, error: null }))
          .catch((error: unknown) => ({ data: null, error: { message: error instanceof Error ? error.message : "Backup read failed" } }))
        : await page(last);
      if (!error) { rows = (data ?? []) as Row[]; break; }
      if (attempt >= 2) throw new Error(`${table}: ${error.message}`);
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
    out.push(...rows);
    onPage(rows.length);
    if (rows.length < PAGE) return out;
    last = rows[rows.length - 1];
  }
}
