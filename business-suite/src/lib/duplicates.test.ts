import { describe, expect, it } from "vitest";
import { phoneKey, planKeep } from "./duplicates";

describe("phoneKey", () => {
  it("treats UK formats as one number", () => {
    expect(phoneKey("+44 7700 900123")).toBe("7700900123");
    expect(phoneKey("07700900123")).toBe("7700900123");
    expect(phoneKey("7700 900 123")).toBe("7700900123");
  });
});

describe("planKeep", () => {
  const now = new Date("2026-10-14T00:00:00Z");
  const leads = [
    { id: "a" },
    { id: "b", last_call_outcome: "interested" },
    { id: "c", follow_up_at: "2026-10-20T00:00:00Z" },
    { id: "d", last_call_outcome: "busy" },
  ];
  it("deletes the other copies but never protected ones", () => {
    const r = planKeep(leads, "a", now);
    expect(r.toDelete.map((l) => l.id)).toEqual(["d"]);
    expect(r.blocked.map((b) => b.lead.id)).toEqual(["b", "c"]);
  });
  it("keeping a protected lead deletes the unprotected others", () => {
    expect(planKeep(leads, "b", now).toDelete.map((l) => l.id)).toEqual(["a", "d"]);
  });
});
