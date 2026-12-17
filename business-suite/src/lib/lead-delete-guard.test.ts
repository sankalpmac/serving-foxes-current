import { describe, expect, it } from "vitest";

import { leadDeleteBlockReason, splitByDeleteGuard } from "./lead-delete-guard";

const now = new Date("2026-10-13T12:00:00Z");

describe("leadDeleteBlockReason", () => {
  it("blocks a lead with a future follow-up", () => {
    expect(
      leadDeleteBlockReason({ follow_up_at: "2026-10-14T10:00:00Z" }, now),
    ).toMatch(/follow-up/i);
  });

  it("allows a lead whose follow-up is in the past", () => {
    expect(
      leadDeleteBlockReason({ follow_up_at: "2026-10-12T10:00:00Z" }, now),
    ).toBeNull();
  });

  it("blocks interested and callback outcomes", () => {
    expect(leadDeleteBlockReason({ last_call_outcome: "interested" }, now)).toMatch(/interested/i);
    expect(leadDeleteBlockReason({ last_call_outcome: "callback" }, now)).toMatch(/callback/i);
  });

  it("allows other outcomes and never-called leads", () => {
    expect(leadDeleteBlockReason({ last_call_outcome: "not interested" }, now)).toBeNull();
    expect(leadDeleteBlockReason({ last_call_outcome: null }, now)).toBeNull();
    expect(leadDeleteBlockReason({}, now)).toBeNull();
  });
});

describe("splitByDeleteGuard", () => {
  it("separates protected leads from deletable ones", () => {
    const leads = [
      { id: 1, last_call_outcome: "interested" },
      { id: 2, follow_up_at: "2026-10-20T09:00:00Z" },
      { id: 3, last_call_outcome: "no answer" },
    ];
    const { deletable, protectedLeads } = splitByDeleteGuard(leads, now);
    expect(deletable.map((l) => l.id)).toEqual([3]);
    expect(protectedLeads.map((p) => p.lead.id)).toEqual([1, 2]);
  });
});
