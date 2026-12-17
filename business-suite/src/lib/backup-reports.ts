import { toCsv } from "./csv-export";
import type { BackupRow } from "./backup-format";

export const OUTCOMES = ["interested", "not interested", "callback", "voicemail", "no answer", "busy", "wrong number", "not called yet"];
const connected = new Set(["interested", "not interested", "callback"]);
export function outcomeOf(lead: BackupRow): string {
  return String(lead["last_call_outcome"] || "not called yet").trim().toLowerCase().replace(/_/g, " ");
}
const cell = (v: unknown): string => v == null ? "" : Array.isArray(v) ? v.join("; ") : typeof v === "object" ? JSON.stringify(v) : String(v);
export function reportCsv(rows: BackupRow[], columns?: string[]): string {
  const keys = columns ?? [...new Set(rows.flatMap(row => Object.keys(row)))];
  return "\ufeff" + toCsv([keys, ...rows.map(row => keys.map(key => cell(row[key])))]);
}
export function leadMetrics(leads: BackupRow[], calls: BackupRow[]): Record<string, number> {
  const outcomes: Record<string, number> = Object.fromEntries(OUTCOMES.map(o => [o, 0]));
  for (const lead of leads) { const o = outcomeOf(lead); outcomes[o] = (outcomes[o] ?? 0) + 1; }
  return {
    total_leads: leads.length,
    assigned_leads: leads.filter(l => l["assigned_to"]).length,
    unassigned_leads: leads.filter(l => !l["assigned_to"]).length,
    called_leads: leads.filter(l => outcomeOf(l) !== "not called yet").length,
    connected_leads: leads.filter(l => connected.has(outcomeOf(l))).length,
    call_attempts: calls.length,
    scheduled_follow_ups: leads.filter(l => l["follow_up_at"]).length,
    ...outcomes,
  };
}
export function marketingReports(leads: BackupRow[], calls: BackupRow[], profiles: BackupRow[]) {
  const names = new Map(profiles.map(p => [p["id"], p["full_name"] || p["email"] || p["id"]]));
  const callerIds = [...new Set([...leads.map(l => l["assigned_to"]), ...calls.map(c => c["caller_id"])].filter(Boolean))];
  const callers = callerIds.map(id => ({ caller_id: id, caller_name: names.get(id) ?? id, ...callerReportMetrics(leads, calls, id) }));
  const daily = new Map<string, BackupRow>();
  for (const call of calls) {
    const date = String(call["created_at"]).slice(0, 10);
    const id = call["caller_id"];
    const key = `${date}:${id}`;
    const row = daily.get(key) ?? { date_utc: date, caller_id: id, caller_name: names.get(id) ?? id, call_attempts: 0, ...Object.fromEntries(OUTCOMES.map(o => [o, 0])) };
    row["call_attempts"] = Number(row["call_attempts"]) + 1;
    const outcome = String(call["outcome"] ?? "unknown").toLowerCase().replace(/_/g, " ");
    row[outcome] = Number(row[outcome] ?? 0) + 1;
    daily.set(key, row);
  }
  return {
    "analytics_overview.csv": reportCsv([leadMetrics(leads, calls)]),
    "analytics_by_caller.csv": reportCsv(callers),
    "daily_call_outcomes_utc.csv": reportCsv([...daily.values()].sort((a, b) => String(a["date_utc"]).localeCompare(String(b["date_utc"])) )),
    "called_leads.csv": reportCsv(leads.filter(l => outcomeOf(l) !== "not called yet")),
    "interested_leads.csv": reportCsv(leads.filter(l => outcomeOf(l) === "interested")),
    "callback_leads.csv": reportCsv(leads.filter(l => outcomeOf(l) === "callback")),
    "follow_up_leads.csv": reportCsv(leads.filter(l => l["follow_up_at"] || ["interested", "callback"].includes(outcomeOf(l)))),
  };
}
export function callerReportMetrics(leads: BackupRow[], calls: BackupRow[], caller: unknown): Record<string, number> {
  const assigned = leads.filter(l => l["assigned_to"] === caller);
  const ownCalls = calls.filter(c => c["caller_id"] === caller);
  const latest = new Map<unknown, BackupRow>();
  for (const call of [...ownCalls].sort((a, b) => String(a["created_at"] ?? "").localeCompare(String(b["created_at"] ?? "")) || String(a["id"] ?? "").localeCompare(String(b["id"] ?? "")))) {
    if (call["lead_id"]) latest.set(call["lead_id"], { id: call["lead_id"], last_call_outcome: call["outcome"] });
  }
  const activity = leadMetrics([...latest.values()], ownCalls);
  return { ...leadMetrics(assigned, []), ...Object.fromEntries(OUTCOMES.map(o => [o, activity[o] ?? 0])),
    called_leads: latest.size, connected_leads: activity["connected_leads"] ?? 0, call_attempts: ownCalls.length,
    assigned_previously_called_leads: assigned.filter(l => outcomeOf(l) !== "not called yet").length };
}
export function invitationDetails(c: BackupRow): BackupRow {
  const count = Number(c["invite_count"] ?? 0);
  const sent = count > 0 || Boolean(c["invite_sent_at"]);
  return { ...c, invitation_email_status: sent ? "sent" : "not sent", recorded_invite_count: count, last_invitation_sent_at_utc: c["invite_sent_at"] ?? "", email_available: Boolean(c["email"]), cv_archive_folder: `cv-files/${c["id"]}/` };
}
export function hiringReports(candidates: BackupRow[]) {
  const rows = candidates.map(invitationDetails);
  const sent = rows.filter(c => c["invitation_email_status"] === "sent");
  const unsent = rows.filter(c => c["invitation_email_status"] === "not sent");
  const positions = [...new Set(rows.map(c => String(c["position_applied"] || "No position").trim().toLowerCase()))];
  const summarize = (group: BackupRow[]) => ({ candidates: group.length, emailed: group.filter(c => c["invitation_email_status"] === "sent").length, not_emailed: group.filter(c => c["invitation_email_status"] === "not sent").length, recorded_invites: group.reduce((sum, c) => sum + Number(c["invite_count"] ?? 0), 0), missing_email: group.filter(c => !c["email"]).length });
  return {
    "hiring_overview.csv": reportCsv([summarize(rows)]),
    "candidates_detailed.csv": reportCsv(rows),
    "emailed_candidates.csv": reportCsv(sent),
    "not_emailed_candidates.csv": reportCsv(unsent),
    "hiring_by_position.csv": reportCsv(positions.map(position => ({ position, ...summarize(rows.filter(c => String(c["position_applied"] || "No position").trim().toLowerCase() === position)) }))),
    "hiring_by_status.csv": reportCsv([...new Set(rows.map(c => c["status"]))].map(status => ({ status, ...summarize(rows.filter(c => c["status"] === status)) }))),
  };
}