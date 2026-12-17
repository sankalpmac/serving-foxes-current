import { describe, expect, it } from "vitest";
import { callerReportMetrics, hiringReports, invitationDetails, leadMetrics, marketingReports } from "./backup-reports";

describe("detailed backups", () => {
  it("does not credit a new assignee with the original caller's activity", () => {
    const leads = [{ id: "lead", assigned_to: "new", last_call_outcome: "interested" }];
    const calls = [{ id: "call", lead_id: "lead", caller_id: "original", outcome: "interested" }];
    expect(callerReportMetrics(leads, calls, "new")).toMatchObject({ called_leads: 0, connected_leads: 0, interested: 0, call_attempts: 0, assigned_leads: 1 });
    expect(callerReportMetrics(leads, calls, "original")).toMatchObject({ called_leads: 1, connected_leads: 1, interested: 1, call_attempts: 1, assigned_leads: 0 });
  });
  it("counts a caller's repeat calls once per lead using their latest outcome", () => {
    expect(callerReportMetrics([], [
      { id: "a", lead_id: "lead", caller_id: "original", outcome: "interested", created_at: "2026-11-01" },
      { id: "b", lead_id: "lead", caller_id: "original", outcome: "not interested", created_at: "2026-11-02" },
    ], "original")).toMatchObject({ called_leads: 1, interested: 0, "not interested": 1, call_attempts: 2 });
  });
  it("counts distinct called leads separately from repeated call attempts and includes zero outcomes", () => {
    const result = leadMetrics([{id:"1", last_call_outcome:"interested"}, {id:"2", last_call_outcome:"callback"}, {id:"3"}], [{lead_id:"1"}, {lead_id:"1"}, {lead_id:"2"}]);
    expect(result["called_leads"]).toBe(2);
    expect(result["call_attempts"]).toBe(3);
    expect(result["interested"]).toBe(1);
    expect(result["callback"]).toBe(1);
    expect(result["busy"]).toBe(0);
  });
  it("keeps detailed lead fields and original dates in outcome exports", () => {
    const files = marketingReports([{ id:"1", last_call_outcome:"callback", phone:"012345", notes:"call tomorrow", follow_up_at:"2026-10-20T12:34:56Z" }], [], []);
    expect(files["callback_leads.csv"]).toContain("012345");
    expect(files["callback_leads.csv"]).toContain("2026-10-20T12:34:56Z");
    expect(files["callback_leads.csv"]).toContain("call tomorrow");
  });
  it("identifies emailed candidates even when only the historical sent date exists", () => {
    const row = invitationDetails({id:"1", invite_count:0, invite_sent_at:"2026-10-19T16:09:00Z"});
    expect(row["invitation_email_status"]).toBe("sent");
    expect(row["last_invitation_sent_at_utc"]).toBe("2026-10-19T16:09:00Z");
  });
  it("exports unemailed candidates separately without losing scores or details", () => {
    const reports = hiringReports([{id:"1", full_name:"Unsent person", invite_count:0, ai_score:8, summary:"Experienced"}, {id:"2", full_name:"Sent person", invite_count:2}]);
    expect(reports["not_emailed_candidates.csv"]).toContain("Unsent person");
    expect(reports["not_emailed_candidates.csv"]).not.toContain("Sent person");
    expect(reports["not_emailed_candidates.csv"]).toContain("Experienced");
    expect(reports["emailed_candidates.csv"]).toContain("Sent person");
  });
});