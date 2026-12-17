import { expect, it } from "vitest";
import { canUsePersonalTemplate } from "./personal-email-templates";

it("members can use their own templates but not another member's", () => {
  expect(canUsePersonalTemplate("member-a", "member-a")).toBe(true);
  expect(canUsePersonalTemplate("member-b", "member-a")).toBe(false);
});
it("shared templates remain available to every member", () => {
  expect(canUsePersonalTemplate(null, "member-a")).toBe(true);
});