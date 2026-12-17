import { useState, type ReactNode } from "react";
import JSZip from "jszip";
import { DatabaseBackup } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { fetchAllRows } from "@/lib/backup-fetch";
import { toCsv, todayStamp } from "@/lib/csv-export";
import { FOLLOW_UP_BACKUP_TABLES, digest, type BackupPayload } from "@/lib/backup-format";
import { marketingReports } from "@/lib/backup-reports";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

const fetchAll = (table: string, order: string, onPage: (n: number) => void): Promise<Row[]> =>
  fetchAllRows(table, table === "follow_up_process_settings" ? ["process"] : table === "follow_up_whatsapp_stages" ? ["product", "stage"] : table === "csv_source_leads" ? ["lead_id", "source_id"] : [order], onPage);

const cell = (v: unknown) =>
  v == null ? "" : Array.isArray(v) ? v.join("; ") : typeof v === "object" ? JSON.stringify(v) : String(v);

function tableCsv(rows: Row[], cols?: string[]) {
  const keys = cols ?? Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  return "\ufeff" + toCsv([keys, ...rows.map((r) => keys.map((k) => cell(r[k])))]);
}

export function FullBackupButton({ analytics = false, renderAction }: { analytics?: boolean; renderAction?: (action: { run: () => Promise<void>; busy: boolean; count: number }) => ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(0);

  async function run() {
    setBusy(true);
    setCount(0);
    const tick = (n: number) => setCount((c) => c + n);
    try {
      const [leads, calls, events, sources, tags, profiles, lists, members, sessions, targets, finderJobs, finderRows, emailTemplates, emailInboxes, leadEmails, emailReplies, statusPeriods, attendanceViolations, lemlistReplies, lemlistSent] = await Promise.all([
        fetchAll("leads", "id", tick),
        fetchAll("call_logs", "id", tick),
        fetchAll("lead_events", "id", tick),
        fetchAll("csv_sources", "id", tick),
        fetchAll("csv_source_leads", "lead_id", tick),
        fetchAll("profiles", "id", tick),
        fetchAll("email_lists", "id", tick),
        fetchAll("email_list_members", "id", tick),
        fetchAll("work_sessions", "id", tick),
        fetchAll("performance_targets", "id", tick),
        fetchAll("email_finder_jobs", "id", tick),
        fetchAll("email_finder_rows", "id", tick),
        fetchAll("email_templates", "id", tick),
        fetchAll("email_inboxes", "kind", tick),
        fetchAll("lead_emails", "id", tick),
        fetchAll("lead_email_replies", "id", tick),
        fetchAll("work_status_periods", "id", tick),
        fetchAll("attendance_violations", "id", tick),
        fetchAll("lemlist_replies", "id", tick),
        fetchAll("lemlist_sent", "id", tick),
      ]);

      const name = new Map(profiles.map((p) => [p.id as string, (p.full_name as string) || (p.email as string)]));
      const srcLabel = new Map(sources.map((s) => [s.id as string, s.label as string]));
      const leadName = new Map(leads.map((l) => [l.id as string, l.full_name as string]));
      const leadTags = new Map<string, string[]>();
      for (const t of tags) {
        const k = t.lead_id as string;
        leadTags.set(k, [...(leadTags.get(k) ?? []), srcLabel.get(t.source_id as string) ?? (t.source_id as string)]);
      }
      const callsBy = new Map<string, Row[]>();
      for (const c of calls) callsBy.set(c.lead_id as string, [...(callsBy.get(c.lead_id as string) ?? []), c]);
      const eventsBy = new Map<string, Row[]>();
      for (const e of events) eventsBy.set(e.lead_id as string, [...(eventsBy.get(e.lead_id as string) ?? []), e]);

      const leadRows = leads.map((l) => {
        const lc = callsBy.get(l.id as string) ?? [];
        const outcomes = lc.reduce<Record<string, number>>((a, c) => ((a[c.outcome as string] = (a[c.outcome as string] ?? 0) + 1), a), {});
        return {
          ...l,
          assigned_to_name: name.get(l.assigned_to as string) ?? "",
          created_by_name: name.get(l.created_by as string) ?? "",
          csv_files: leadTags.get(l.id as string) ?? [],
          total_calls: lc.length,
          outcome_counts: Object.entries(outcomes).map(([k, v]) => `${k}: ${v}`),
          all_call_notes: lc
            .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
            .filter((c) => c.notes)
            .map((c) => `[${c.created_at}] ${c.outcome}: ${c.notes}`),
          timeline_entries: lc.length + (eventsBy.get(l.id as string)?.length ?? 0),
        };
      });

      const timeline = [
        ...events.map((e) => ({
          lead_id: e.lead_id, lead_name: leadName.get(e.lead_id as string) ?? "(deleted lead)", at: e.created_at,
          kind: "event", type: e.type, detail: e.detail, by: e.actor_name ?? name.get(e.actor_id as string) ?? "",
        })),
        ...calls.map((c) => ({
          lead_id: c.lead_id, lead_name: leadName.get(c.lead_id as string) ?? "(deleted lead)", at: c.created_at,
          kind: "call", type: c.outcome, detail: c.notes, by: name.get(c.caller_id as string) ?? "",
          duration_seconds: c.duration_seconds, recording_url: c.recording_url,
        })),
        ...leadEmails.map((m) => ({
          lead_id: m.lead_id, lead_name: leadName.get(m.lead_id as string) ?? "(deleted lead)", at: m.sent_at,
          kind: "email_sent", type: m.kind, detail: `${m.subject}\n\n${m.body}`, by: m.sent_by_name ?? "",
        })),
        ...emailReplies.map((r) => ({
          lead_id: r.lead_id, lead_name: leadName.get(r.lead_id as string) ?? "(deleted lead)", at: r.received_at,
          kind: "email_reply", type: r.kind, detail: r.body ?? r.snippet, by: r.from_email ?? "",
        })),
      ].sort((a, b) => String(a.lead_id).localeCompare(String(b.lead_id)) || String(a.at).localeCompare(String(b.at)));

      const zip = new JSZip();
      const payload: BackupPayload = {
        format: "serving-foxes-backup", version: 1, module: "marketing", exportedAt: new Date().toISOString(),
        tables: { leads, call_logs: calls, lead_events: events, csv_sources: sources, csv_source_leads: tags, email_lists: lists, email_list_members: members, work_sessions: sessions, performance_targets: targets, email_finder_jobs: finderJobs, email_finder_rows: finderRows, email_templates: emailTemplates, email_inboxes: emailInboxes, lead_emails: leadEmails, lead_email_replies: emailReplies, work_status_periods: statusPeriods, attendance_violations: attendanceViolations, lemlist_replies: lemlistReplies, lemlist_sent: lemlistSent },
        profiles, files: {},
      };
      for (const table of FOLLOW_UP_BACKUP_TABLES) {
        const rows = await fetchAll(table, "id", tick);
        payload.tables[table] = rows;
        zip.file(`${table}.csv`, tableCsv(rows));
      }
      const raw = JSON.stringify(payload);
      zip.file("backup.json", raw);
      zip.file("checksums.json", JSON.stringify({ "backup.json": await digest(raw) }));
      zip.file("leads.csv", tableCsv(leadRows));
      zip.file("timeline_all_leads.csv", tableCsv(timeline, ["lead_id", "lead_name", "at", "kind", "type", "detail", "by", "duration_seconds", "recording_url"]));
      zip.file("call_history.csv", tableCsv(calls.map((c) => ({ ...c, lead_name: leadName.get(c.lead_id as string) ?? "", caller_name: name.get(c.caller_id as string) ?? "" }))));
      zip.file("lead_events.csv", tableCsv(events));
      zip.file("csv_files.csv", tableCsv(sources));
      zip.file("csv_file_tags.csv", tableCsv(tags.map((t) => ({ ...t, csv_label: srcLabel.get(t.source_id as string) ?? "" }))));
      zip.file("team_members.csv", tableCsv(profiles));
      zip.file("email_lists.csv", tableCsv(lists));
      zip.file("email_list_members.csv", tableCsv(members));
      zip.file("attendance_sessions.csv", tableCsv(sessions.map((s) => ({ ...s, member_name: name.get(s.user_id as string) ?? "" }))));
      for (const [path, csv] of Object.entries(marketingReports(leadRows, calls, profiles))) zip.file(path, csv);
      zip.file("performance_targets.csv", tableCsv(targets));
      zip.file("email_finder_jobs.csv", tableCsv(finderJobs));
      zip.file("email_finder_rows.csv", tableCsv(finderRows));
      zip.file("email_templates.csv", tableCsv(emailTemplates));
      zip.file("email_inboxes.csv", tableCsv(emailInboxes));
      zip.file("lead_emails_sent.csv", tableCsv(leadEmails.map((m) => ({ ...m, lead_name: leadName.get(m.lead_id as string) ?? "" }))));
      zip.file("attendance_status_periods.csv", tableCsv(statusPeriods.map((r) => ({ ...r, member: name.get(r.user_id as string) ?? "" }))));
      zip.file("attendance_violations.csv", tableCsv(attendanceViolations));
      zip.file("lemlist_replies.csv", tableCsv(lemlistReplies.map((r) => ({ ...r, lead_name: leadName.get(r.lead_id as string) ?? "" }))));
      zip.file("lemlist_replies_sent.csv", tableCsv(lemlistSent.map((r) => ({ ...r, lead_name: leadName.get(r.lead_id as string) ?? "" }))));
      zip.file("lead_email_replies.csv", tableCsv(emailReplies.map((r) => ({ ...r, lead_name: leadName.get(r.lead_id as string) ?? "" }))));
      zip.file("README.txt", `Full backup exported ${payload.exportedAt}\nLeads: ${leads.length}\nCalls: ${calls.length}\nTimeline events: ${events.length}\n\nAnalytics counts cover ALL current leads, regardless of screen filters. Called/connected/interested/callback counts use each lead's latest outcome; call attempts include repeat calls. Caller lead counts use the current assignment; call attempts use the caller who logged each call. Daily activity is grouped by UTC date; original timestamps retain full recorded precision.\n\nleads.csv includes every field plus caller names, CSV labels, call totals and notes. Outcome files contain complete lead details. call_history.csv and timeline_all_leads.csv contain all recorded calls, events, notes, dates and actors. backup.json preserves raw records and links for future restoration. Deleted data and unrecorded history cannot be recovered by this export.\n`);

      const blob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${analytics ? "analytics-backup" : "full-backup"}-${todayStamp()}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      toast.success(`Backup downloaded: ${leads.length.toLocaleString()} leads, ${calls.length.toLocaleString()} calls`);
    } catch (e) {
      toast.error(`Backup failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  if (renderAction) return renderAction({ run, busy, count });

  return (
    <Button size="sm" variant="outline" disabled={busy} onClick={run} title="Download all lead details, analytics counts, calls and timelines">
      <DatabaseBackup className="size-4" />
      {busy ? `Exporting… ${count.toLocaleString()} rows` : analytics ? "Detailed backup" : "Full backup"}
    </Button>
  );
}
