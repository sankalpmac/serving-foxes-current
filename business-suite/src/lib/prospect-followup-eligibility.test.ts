import { describe, expect, it } from "vitest";

// Optional authenticated integration test; never writes prospects or sends messages.
const url = process.env['FOLLOWUP_TEST_URL'];
const key = process.env['FOLLOWUP_TEST_KEY'];
const token = process.env['FOLLOWUP_TEST_TOKEN'];
describe.skipIf(!url || !key || !token)("stored follow-up eligibility", () => {
  async function eligible(outcome: string, attempts: number, open = true) {
    if (!url || !key || !token) throw new Error("Authenticated test configuration required");
    const response = await fetch(`${url}/rest/v1/rpc/prospect_followup_eligible`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_outcome: outcome, p_attempts: attempts, p_contact_open: open }),
    });
    expect(response.status).toBe(200);
    return response.json();
  }
  it.each(["interested", "callback"])("includes %s with zero attempts", async outcome => {
    expect(await eligible(outcome, 0)).toBe(true);
  });
  it("keeps prospects through twelve attempts", async () => {
    expect(await eligible("callback", 12)).toBe(true);
  });
  it("keeps Interested prospects at and beyond thirteen attempts", async () => {
    expect(await eligible("interested", 13)).toBe(true);
    expect(await eligible("interested", 30)).toBe(true);
  });
  it("retains callbacks after thirteen attempts without authorizing another call", async () => {
    expect(await eligible("callback", 13)).toBe(true);
    expect(await eligible("callback", 30)).toBe(true);
  });
  it("keeps busy prospects", async () => {
    expect(await eligible("busy", 30)).toBe(true);
  });
  it.each(["wrong number", "no answer", "voicemail"])("excludes %s", async outcome => {
    expect(await eligible(outcome, 0)).toBe(false);
  });
  it("excludes a member-recorded win", async () => {
    expect(await eligible("won", 2)).toBe(false);
  });
  it("excludes changed outcomes", async () => {
    expect(await eligible("not interested", 2)).toBe(false);
  });
  it("excludes opted-out contacts", async () => {
    expect(await eligible("callback", 2, false)).toBe(false);
    expect(await eligible("interested", 30, false)).toBe(false);
  });
});