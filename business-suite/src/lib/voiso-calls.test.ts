import { describe, expect, it } from "vitest";

import { cdrToRow, isRealCall, type VoisoCdr } from "./voiso-calls";

const call = (over: Partial<VoisoCdr> & { talk?: number; ivr?: number; end_reason?: string } = {}): VoisoCdr => ({
  id: "x",
  subtype: over.subtype ?? "outbound",
  disposition: over.disposition ?? "answered",
  to: { phone_number: "447700900123" },
  data: { end_reason: over.end_reason ?? "agent", durations: { talk: over.talk ?? 75, ivr: over.ivr ?? 0, overall: 80 } },
  started_at: "2026-10-30T10:00:00Z",
});

describe("real call rule", () => {
  it("counts an answered call with 30+ seconds of talk", () => {
    expect(isRealCall(call({ talk: 30 }))).toBe(true);
  });
  it("drops calls under 30 seconds of talk", () => {
    expect(isRealCall(call({ talk: 29.9 }))).toBe(false);
  });
  it("drops calls that went to an IVR / automated menu", () => {
    expect(isRealCall(call({ talk: 120, ivr: 12 }))).toBe(false);
    expect(isRealCall(call({ talk: 120, end_reason: "machine" }))).toBe(false);
  });
  it("drops unanswered and inbound calls", () => {
    expect(isRealCall(call({ disposition: "no_answer" }))).toBe(false);
    expect(isRealCall(call({ subtype: "inbound" }))).toBe(false);
  });
  it("100 dialled with 40 short leaves 60 real", () => {
    const calls = [...Array(60)].map(() => call({ talk: 45 })).concat([...Array(40)].map(() => call({ talk: 10 })));
    expect(calls.filter(isRealCall).length).toBe(60);
  });
  it("matches the called number by its last 10 digits", () => {
    expect(cdrToRow(call()).phone_key).toBe("7700900123");
  });
});
