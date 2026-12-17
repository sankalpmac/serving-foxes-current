import { describe, expect, it } from "vitest";
import {
  bandFor,
  positionKey,
  formatPosition,
  matchesHiringFilters,
  DEFAULT_HIRING_FILTERS,
  type HiringFilterCandidate,
} from "./hiring-filters";

const candidate: HiringFilterCandidate = {
  full_name: "Alex",
  email: "alex@example.com",
  phone: null,
  location: "London",
  current_title: "Payment Consultant",
  years_experience: 10,
  skills: ["Sales", "CRM"],
  education: "MBA",
  summary: null,
  position_applied: "PAYMENT CONSULTANT",
  ai_score: 8,
  parse_status: "done",
  status: "new",
  invite_count: 0,
  cv_file_name: "alex.pdf",
};
describe("hiring filters", () => {
  it("normalizes entered positions to first-letter-only capitalization", () => {
    expect(formatPosition("PAYMENT CONSULTANT")).toBe("Payment consultant");
    expect(formatPosition(" Sales   Phone Caller ")).toBe("Sales phone caller");
    expect(formatPosition(null)).toBe("");
  });
  it("groups capitalization and whitespace variants together", () => {
    expect(positionKey(" PAYMENT   CONSULTANT ")).toBe(positionKey("Payment Consultant"));
    expect(positionKey("Sales Caller")).not.toBe(positionKey("Payment Consultant"));
  });
  it("uses non-overlapping experience bands at 5, 10 and 15 years", () => {
    expect([0, 4.9, 5, 9.9, 10, 14.9, 15, 25, null].map(bandFor)).toEqual([
      "0-5",
      "0-5",
      "5-10",
      "5-10",
      "10-15",
      "10-15",
      "15+",
      "15+",
      "unknown",
    ]);
  });
  it("combines detailed filters and requires every requested skill", () => {
    expect(
      matchesHiringFilters(candidate, {
        ...DEFAULT_HIRING_FILTERS,
        location: "london",
        skills: "sales, crm",
        minYears: "10",
        maxScore: "8",
        invites: "unsent",
      }),
    ).toBe(true);
    expect(
      matchesHiringFilters(candidate, { ...DEFAULT_HIRING_FILTERS, skills: "sales, python" }),
    ).toBe(false);
    expect(matchesHiringFilters(candidate, { ...DEFAULT_HIRING_FILTERS, minScore: "9" })).toBe(
      false,
    );
  });
});
