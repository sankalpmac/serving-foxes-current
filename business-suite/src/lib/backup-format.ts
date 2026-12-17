export type BackupRow = Record<string, unknown>;
export type BackupModule = "marketing" | "hiring";
export const FOLLOW_UP_BACKUP_TABLES = ["follow_up_sequences", "follow_up_steps", "follow_up_templates", "follow_up_whatsapp_stages", "follow_up_process_settings", "inbound_lead_events", "follow_up_settings", "sms_sequence_runs", "follow_up_enrolments", "follow_up_tasks"] as const;
export const BACKUP_TABLES = {
  marketing: ["csv_sources", "leads", "lead_events", "csv_source_leads", "email_lists", "email_list_members", "work_sessions", "performance_targets", "email_finder_jobs", "email_finder_rows", "email_templates", "email_inboxes", "work_status_periods", "attendance_violations", "lemlist_replies", "lemlist_sent", ...FOLLOW_UP_BACKUP_TABLES, "call_logs", "lead_emails", "lead_email_replies"],
  hiring: ["hiring_config", "candidates"],
} as const;
const OPTIONAL_TABLES = [...FOLLOW_UP_BACKUP_TABLES,"email_templates", "email_inboxes", "lead_emails", "lead_email_replies", "work_status_periods", "attendance_violations", "lemlist_replies", "lemlist_sent"];
export type BackupPayload = {
  format: "serving-foxes-backup";
  version: 1;
  module: BackupModule;
  exportedAt: string;
  tables: Record<string, BackupRow[]>;
  profiles: BackupRow[];
  files: Record<string, string>;
};

export function validateBackup(value: unknown, module: BackupModule): BackupPayload {
  const p = value as BackupPayload;
  if (!p || p.format !== "serving-foxes-backup" || p.version !== 1 || p.module !== module) {
    throw new Error(`Choose a versioned ${module} backup exported by this platform. Older spreadsheet-only ZIPs cannot be restored safely; take a new Full backup.`);
  }
  if (!p.tables || !Array.isArray(p.profiles) || !p.files || typeof p.files !== "object" || Array.isArray(p.files)) throw new Error("Incomplete backup.");
  const allowed: readonly string[] = BACKUP_TABLES[module];
  if (Object.keys(p.tables).some(t => !allowed.includes(t))) throw new Error("Unexpected backup table.");
  // Tables added after a backup format was first released are optional, so older backups still validate.
  for (const t of OPTIONAL_TABLES) if (allowed.includes(t) && !(t in p.tables)) p.tables[t] = [];
  for (const t of allowed) {
    const rows = p.tables[t];
    if (!Array.isArray(rows)) throw new Error(`Missing ${t} data.`);
    const seen = new Set<string>();
    for (const row of rows) {
      if (!row || typeof row !== "object" || Array.isArray(row)) throw new Error(`Invalid ${t} row.`);
      const key = t === "follow_up_process_settings" ? String(row['process']) : t === "follow_up_whatsapp_stages" ? `${row['product']}:${row['stage']}` : t === "follow_up_settings" ? String(row["id"]) : t === "csv_source_leads" ? `${row["source_id"]}:${row["lead_id"]}` : row["id"];
      if (typeof key !== "string" || !key || seen.has(key)) throw new Error(`Missing or repeated record ID in ${t}.`);
      seen.add(key);
    }
  }
  for (const path of Object.values(p.files)) {
    if (typeof path !== "string" || !path.startsWith("cv-files/") || path.split("/").includes("..")) throw new Error("Invalid CV archive path.");
  }
  if (module === "hiring" && (p.tables["candidates"] ?? []).some(c => typeof c["cv_path"] !== "string" || !p.files[String(c["id"])])) throw new Error("Backup is missing candidate CV files.");
  if (module === "marketing" && (p.tables["csv_sources"] ?? []).some(s => s["deleting_at"])) throw new Error("This backup contains an unfinished CSV deletion. Finish deletion and export again.");
  return p;
}

export async function digest(text: string | ArrayBuffer): Promise<string> {
  const bytes = typeof text === "string" ? new TextEncoder().encode(text) : text;
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b => b.toString(16).padStart(2, "0")).join("");
}

export function referencedMembers(p: BackupPayload): string[] {
  const keys = ["assigned_to", "created_by", "caller_id", "actor_id", "user_id", "edited_by", "approved_by", "enrolled_by", "done_by", "agent_id"];
  return [...new Set(Object.values(p.tables).flatMap(rows => rows.flatMap(row => keys.flatMap(k => typeof row[k] === "string" ? [row[k] as string] : []))))];
}