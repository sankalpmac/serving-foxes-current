import { supabase } from "@/integrations/supabase/client";

type Rpc = (n: string, a?: Record<string, unknown>) => Promise<{ data: unknown; error: Error | null }>;
const rpc = supabase.rpc.bind(supabase) as unknown as Rpc;

export type CsvDeletePreview = { total: number; shared: number; protected: number; to_delete: number; assigned: number };
type Step = { deleted: number; remaining: number; done: boolean; kept?: number };

/** Leads that will actually be deleted: only-in-this-CSV and not protected. */
export function csvDeleteCount(p: Pick<CsvDeletePreview, "total" | "shared" | "protected">): number {
  return Math.max(0, p.total - p.shared - p.protected);
}

export async function previewCsvDelete(id: string): Promise<CsvDeletePreview> {
  const { data, error } = await rpc("csv_delete_preview", { p_source: id });
  if (error) throw error;
  return data as CsvDeletePreview;
}

const running = new Set<string>();

/**
 * Marks the CSV as "being deleted" (server-side, so it survives a closed tab)
 * and deletes its leads in batches until finished. Safe to call again to resume.
 */
export async function runCsvDelete(id: string, onProgress?: (deleted: number, remaining: number) => void): Promise<Step | null> {
  if (running.has(id)) return null;
  running.add(id);
  try {
    const b = await rpc("csv_delete_begin", { p_source: id });
    if (b.error) throw b.error;
    let total = 0;
    for (let tries = 0; ; ) {
      const { data, error } = await rpc("csv_delete_step", { p_source: id, p_batch: 500 });
      if (error) {
        if (++tries >= 5) throw error;
        await new Promise((r) => setTimeout(r, 1500 * tries));
        continue;
      }
      tries = 0;
      const s = data as Step;
      total += s.deleted;
      onProgress?.(total, s.remaining);
      if (s.done) return { ...s, deleted: total };
    }
  } finally {
    running.delete(id);
  }
}

/** IDs of CSVs whose deletion was started but not yet finished. */
export async function pendingCsvDeletes(): Promise<string[]> {
  const { data, error } = await supabase.from("csv_sources" as never).select("id").not("deleting_at" as never, "is", null);
  if (error) return [];
  return ((data ?? []) as unknown as { id: string }[]).map((r) => r.id);
}

/** Finishes any CSV deletion interrupted by a closed tab or lost connection. */
export async function resumeCsvDeletes(onDone?: () => void): Promise<void> {
  const ids = await pendingCsvDeletes();
  for (const id of ids) {
    try { await runCsvDelete(id); } catch { /* retried next time */ }
  }
  if (ids.length) onDone?.();
}
