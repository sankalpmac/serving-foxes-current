import { describe, expect, it } from "vitest";
import { canReviewLemlist } from "./lemlist-review";

describe("lemlist review permissions", () => {
  it("allows admins to review the lemlist CSV", () => {
    expect(canReviewLemlist("admin", "lemlist")).toBe(true);
    expect(canReviewLemlist("admin", "other CSV")).toBe(false);
  });
  it("does not allow other roles to mark positive or negative", () => {
    for (const role of ["member", "senior_consultant", "hr_consultant"] as const) {
      expect(canReviewLemlist(role, "lemlist")).toBe(false);
    }
  });
});