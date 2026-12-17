import { describe, expect, it } from "vitest";
import { BACKUP_TABLES, validateBackup, referencedMembers, type BackupPayload } from "./backup-format";
const sample = (): BackupPayload => ({ format: "serving-foxes-backup", version: 1, module: "marketing", exportedAt: "2026-10-19T14:00:00Z", tables: Object.fromEntries(BACKUP_TABLES.marketing.map(t => [t, []])), profiles: [], files: {} });
describe("backup validation", () => {
  it("restores prerequisites before shared follow-up history",()=>{const t=BACKUP_TABLES.marketing;expect(t.indexOf('leads')).toBeLessThan(t.indexOf('follow_up_enrolments'));expect(t.indexOf('email_templates')).toBeLessThan(t.indexOf('follow_up_templates'));expect(t.indexOf('sms_sequence_runs')).toBeLessThan(t.indexOf('follow_up_enrolments'));expect(t.indexOf('follow_up_enrolments')).toBeLessThan(t.indexOf('follow_up_tasks'));});
  it("accepts the numeric singleton settings ID",()=>{const p=sample();p.tables['follow_up_settings']=[{id:1,auto_send_enabled:false}];expect(validateBackup(p,'marketing').tables['follow_up_settings']?.[0]?.['auto_send_enabled']).toBe(false);});
  it("restores task references before recorded calls and emails",()=>{const tables=BACKUP_TABLES.marketing;for(const table of ['call_logs','lead_emails'] as const)expect(tables.indexOf('follow_up_tasks')).toBeLessThan(tables.indexOf(table));expect(tables.indexOf('lead_emails')).toBeLessThan(tables.indexOf('lead_email_replies'));});
  it("rejects ordinary uploads and older spreadsheet-only backups", () => { expect(() => validateBackup({}, "marketing")).toThrow(); });
  it("rejects a backup from the other module", () => { expect(() => validateBackup(sample(), "hiring")).toThrow(); });
  it("retains original IDs, outcomes, dates and arrays", () => { const p=sample(); p.tables["leads"]=[{id:"original-id",last_call_outcome:"callback",follow_up_at:"2026-11-01T12:00:00Z",extra_emails:["a@example.com","b@example.com"]}]; expect(validateBackup(p,"marketing").tables["leads"]?.[0]).toEqual(p.tables["leads"][0]); });
  it("requires every table in the contents checklist", () => { const p=sample(); delete p.tables["lead_events"]; expect(() => validateBackup(p,"marketing")).toThrow(); });
  it("requires a CV attachment for every candidate", () => { const p={...sample(),module:"hiring",tables:{hiring_config:[],candidates:[{id:"1",cv_path:"old.pdf"}]}}; expect(() => validateBackup(p,"hiring")).toThrow(); });
  it("identifies member links for preflight without restoring account permissions", () => { const p=sample(); p.tables["leads"]=[{id:"1",assigned_to:"caller-1",created_by:"admin-1"}]; expect(referencedMembers(p).sort()).toEqual(["admin-1","caller-1"]); });
});
describe("backups taken before lead emails existed", () => {
  it("still validate without the email tables", () => {
    const p = sample();
    delete p.tables["lead_emails"];
    delete p.tables["lead_email_replies"];
    delete p.tables["email_templates"];
    expect(validateBackup(p, "marketing").tables["lead_emails"]).toEqual([]);
  });
});
