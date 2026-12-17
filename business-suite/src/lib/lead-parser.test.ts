import { describe, it, expect } from "vitest";
import { parserArchiveDecision, parserDecision } from "./lead-parser";

describe("parserDecision", () => {
  it("keeps any phone type with Active status", () => {
    for (const t of ["mobile", "landline", "voip", "freephone"])
      expect(parserDecision({ phone_e164: "+447700900000", phone_type: t, ch_status: "Active" })).toEqual({ keep: true });
  });
  it("excludes rows with no cleaned number", () => {
    expect(parserDecision({ phone_e164: "", ch_status: "Active" })).toEqual({ keep: false, reason: "no_number" });
    expect(parserDecision({ phone_e164: null, ch_status: "Active" })).toEqual({ keep: false, reason: "no_number" });
  });
  it("excludes companies that are not Active", () => {
    for (const s of ["Dissolved", "Not found", "Liquidation", "", null])
      expect(parserDecision({ phone_e164: "+447700900000", ch_status: s })).toEqual({ keep: false, reason: "not_active" });
  });
});

describe("failed-lead archive", () => {
  const failed = { phone_e164: "+447700900000", ch_status: "Dissolved" };
  it("hides failed unprotected leads from operational lists", () => {
    expect(parserArchiveDecision(failed, { follow_up_at: null, last_call_outcome: "wrong number" })).toBe(true);
  });
  it("keeps dated follow-ups visible", () => {
    expect(parserArchiveDecision(failed, { follow_up_at: "2026-12-09T12:30:00Z", last_call_outcome: "no answer" })).toBe(false);
  });
  it("keeps callbacks visible", () => {
    expect(parserArchiveDecision(failed, { follow_up_at: null, last_call_outcome: "callback" })).toBe(false);
  });
  it("keeps Interested prospects visible", () => {
    expect(parserArchiveDecision(failed, { follow_up_at: null, last_call_outcome: "interested" })).toBe(false);
  });
  it("keeps Busy prospects visible", () => {
    expect(parserArchiveDecision(failed, { follow_up_at: null, last_call_outcome: "busy" })).toBe(false);
  });
  it("does not archive Active companies with a usable phone", () => {
    expect(parserArchiveDecision({ phone_e164: "+447700900000", ch_status: "Active" }, { follow_up_at: null, last_call_outcome: null })).toBe(false);
  });
  it("requires Companies House status exactly Active", () => {
    expect(parserDecision({ phone_e164: "+447700900000", ch_status: " Active " }).keep).toBe(false);
  });
});
