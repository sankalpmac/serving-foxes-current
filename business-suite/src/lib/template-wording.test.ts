import { describe, expect, it } from "vitest";
import { CONTACT_ROLES, TEMPLATE_SERVICES, changeTemplateWording } from "./template-wording";

describe("template wording choices", () => {
  it.each(CONTACT_ROLES)("selects contact role %s", (role) => {
    expect(changeTemplateWording({ subject: "Hello", body: "Are you the director of {company}?" }, "role", role).body)
      .toBe(`Are you the ${role} of {company}?`);
  });
  it.each(TEMPLATE_SERVICES)("selects service %s", (service) => {
    expect(changeTemplateWording({ subject: "Funding for {company}", body: "Let's discuss funding." }, "service", service))
      .toEqual({ subject: `${service.charAt(0).toUpperCase()}${service.slice(1)} for {company}`, body: `Let's discuss ${service}.` });
  });
  it("inserts a missing role and subsequent changes replace it rather than duplicate it", () => {
    const first = changeTemplateWording({ subject: "Hello", body: "Hello {first_name}," }, "role", "secretary");
    expect(first.body).toBe("Hello {first_name}, secretary");
    expect(changeTemplateWording(first, "role", "owner").body).toBe("Hello {first_name}, owner");
  });
  it("leaves substrings, other text and placeholders unchanged", () => {
    expect(changeTemplateWording({ subject: "Ownership", body: "Ask the director: {first_name}, {company}, {caller_name}" }, "role", "owner"))
      .toEqual({ subject: "Ownership", body: "Ask the owner: {first_name}, {company}, {caller_name}" });
  });
  it("rejects options outside the requested lists", () => {
    const draft = { subject: "Funding", body: "director" };
    expect(changeTemplateWording(draft, "service", "insurance")).toEqual(draft);
  });
});