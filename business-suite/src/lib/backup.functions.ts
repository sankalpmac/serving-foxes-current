import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { BACKUP_TABLES, type BackupModule, type BackupRow } from "./backup-format";
import { z } from "zod";

/** Full backups retain archived records, while ordinary lead/list reads remain restricted. */
export const readArchivedInclusiveBackupPage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({
    table: z.enum(["leads", "csv_source_leads", "email_list_members"]),
    after: z.record(z.string(), z.string()).nullable(),
  }).parse(data))
  .handler(async ({ context, data }) => {
    const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (role.error || !role.data) throw new Error("Admin access required.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const keys = data.table === "csv_source_leads" ? ["lead_id", "source_id"] : ["id"];
    let query = supabaseAdmin.from(data.table).select("*");
    for (const key of keys) query = query.order(key, { ascending: true });
    if (data.after) {
      const first = keys[0]; const second = keys[1];
      if (!first) throw new Error("Missing backup key");
      const a = z.string().uuid().parse(data.after[first]);
      query = second
        ? query.or(`${first}.gt.${a},and(${first}.eq.${a},${second}.gt.${z.string().uuid().parse(data.after[second])})`)
        : query.gt(first, a);
    }
    const response = await query.limit(1000);
    if (response.error) throw new Error("Backup records could not be read");
    return response.data;
  });

export const checkBackupMembers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { ids: string[] }) => data)
  .handler(async ({ context, data }) => {
    const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (role.error || !role.data) throw new Error("Admin access required.");
    if (!Array.isArray(data.ids) || data.ids.length > 250) throw new Error("Invalid member check.");
    if (!data.ids.length) return { missing: [] as string[] };
    const result = await context.supabase.from("profiles").select("id").in("id", data.ids);
    if (result.error) throw new Error(result.error.message);
    return { missing: data.ids.filter(id => !result.data.some(p => p.id === id)) };
  });

export const restoreBackupBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { module: BackupModule; table: string; rows: BackupRow[] }) => {
    if (!BACKUP_TABLES[data.module]?.some(t => t === data.table) || !Array.isArray(data.rows) || data.rows.length > 250) throw new Error("Invalid restore batch.");
    return data;
  })
  .handler(async ({ context, data }) => {
    // The database function independently verifies the admin and only inserts
    // missing primary keys. It never updates or deletes existing records.
    const result = await context.supabase.rpc("restore_backup_batch", { p_table: data.table, p_rows: data.rows as never });
    if (result.error) throw new Error(result.error.message);
    return result.data as { inserted: number; skipped: number };
  });