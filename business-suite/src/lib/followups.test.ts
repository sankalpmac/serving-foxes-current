import { describe, expect, it } from "vitest";
import { conversationClosed, followUpBucket, followUpRemainsActive, isAssignmentLocked, needsCallbackDate, quickPickDate, sortFollowUps } from "./followups";

const now = new Date(2026, 9, 5, 15, 0, 0); // 5 Oct 2026, 15:00 local

describe("follow-up retention", () => {
  it("retains the prospect after one attempt and through twelve combined attempts", () => {
    expect(followUpRemainsActive(1, "callback", "callback")).toBe(true);
    expect(followUpRemainsActive(12, "callback", "callback")).toBe(true);
  });
  it("keeps open conversations after thirteen combined attempts", () => {
    expect(followUpRemainsActive(13, "callback", "callback")).toBe(true);
    expect(followUpRemainsActive(30, "interested", "interested")).toBe(true);
  });
  it("keeps follow-ups after a missed call instead of closing the conversation", () => {
    expect(followUpRemainsActive(3, "interested", "no answer")).toBe(true);
    expect(followUpRemainsActive(3, "callback", "busy")).toBe(true);
  });
  it("recognizes a member-recorded win and customer closure", () => {
    expect(conversationClosed('won')).toBe(true);
    expect(conversationClosed('not interested')).toBe(true);
    expect(conversationClosed('conversation_closed')).toBe(true);
    expect(conversationClosed('callback')).toBe(false);
  });
  it("stops follow-ups when a prospect is won before thirteen attempts", () => {
    expect(followUpRemainsActive(3, "interested", "won")).toBe(false);
  });
  it("finishes when the customer no longer wants the conversation", () => {
    expect(followUpRemainsActive(2, "callback", "not interested")).toBe(false);
  });
});

describe("followUpBucket", () => {
  it("earlier today but before today's start is overdue; yesterday is overdue", () => {
    expect(followUpBucket(new Date(2026, 9, 4, 23, 59), now)).toBe("overdue");
  });
  it("a time earlier today (already passed) still counts as due today", () => {
    expect(followUpBucket(new Date(2026, 9, 5, 9, 0), now)).toBe("today");
  });
  it("tomorrow is upcoming", () => {
    expect(followUpBucket(new Date(2026, 9, 6, 0, 0), now)).toBe("upcoming");
  });
  it("no date means none", () => {
    expect(followUpBucket(null, now)).toBe("none");
  });
});

describe("quickPickDate", () => {
  it("Tomorrow lands on the next day at 10:00", () => {
    const d = quickPickDate(1, now);
    expect([d.getDate(), d.getHours()]).toEqual([6, 10]);
  });
});

describe("sortFollowUps", () => {
  it("combines repeated buckets into one overdue, today, upcoming and no-date group", () => {
    const leads = [6, 5, 4, 5, 6, 4].map((day, id) => ({ id, follow_up_at: new Date(2026, 9, day, 10).toISOString() }));
    const sorted = sortFollowUps([...leads, { id: 6, follow_up_at: null }], now);
    expect(sorted.map((lead) => followUpBucket(lead.follow_up_at, now))).toEqual([
      "overdue", "overdue", "today", "today", "upcoming", "upcoming", "none",
    ]);
    expect(leads.map((lead) => lead.id)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("orders each group by earliest follow-up time", () => {
    const leads = [16, 9, 14].map((hour) => ({ follow_up_at: new Date(2026, 9, 5, hour).toISOString() }));
    expect(sortFollowUps(leads, now).map((lead) => new Date(lead.follow_up_at).getHours())).toEqual([9, 14, 16]);
  });
});

describe("call-back date rule", () => {
  it("is required for Interested and Callback", () => {
    expect(needsCallbackDate("interested")).toBe(true);
    expect(needsCallbackDate("callback")).toBe(true);
  });
  it("is optional for other outcomes", () => {
    expect(needsCallbackDate("not interested")).toBe(false);
    expect(needsCallbackDate("no answer")).toBe(false);
  });
});

describe("follow-up assignment lock", () => {
  it("locks an assigned lead with a follow-up date, including overdue ones", () => {
    expect(isAssignmentLocked({ assigned_to: "m1", follow_up_at: "2026-11-02T10:00:00Z" })).toBe(true);
    expect(isAssignmentLocked({ assigned_to: "m1", follow_up_at: "2020-01-01T10:00:00Z" })).toBe(true);
  });
  it("does not lock leads without a follow-up date or without a member", () => {
    expect(isAssignmentLocked({ assigned_to: "m1", follow_up_at: null })).toBe(false);
    expect(isAssignmentLocked({ assigned_to: null, follow_up_at: "2026-11-02T10:00:00Z" })).toBe(false);
  });
});
