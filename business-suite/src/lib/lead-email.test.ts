import { describe, expect, it } from "vitest";

import { canSendLeadEmail, firstUnsent, matchReplies, namedTemplateChoices, parseCustomEmail, renderTemplate, stripQuoted, templateChoices, templateValues } from "./lead-email";
import { APPROVAL_FOLLOW_UP_TEMPLATES } from './prospect-channel-results';

describe("custom email", () => {
  it("accepts a custom subject and message without interpreting placeholders", () => {
    expect(parseCustomEmail(" Funding for your business ", "Hi Jane,\n\nHere are {custom} terms. ")).toEqual({
      subject: "Funding for your business", body: "Hi Jane,\n\nHere are {custom} terms.",
    });
  });
  it("requires a subject", () => { expect(() => parseCustomEmail("  ", "Hello")).toThrow(); });
  it("requires a message", () => { expect(() => parseCustomEmail("Energy options", "  ")).toThrow(); });
  it("rejects injected subject headers", () => { expect(() => parseCustomEmail("Hello\r\nBcc: other@example.com", "Hello")).toThrow(); });
  it("custom sends do not use up any template", () => {
    const template = { id: "f1", kind: "funding", sort_order: 1, created_at: "2026-11-06" };
    expect(firstUnsent(templateChoices([template], "funding", [{ template_id: null, sent_at: "2026-11-06" }]))?.id).toBe("f1");
  });
});

describe("renderTemplate", () => {
  it("fills lead and caller placeholders", () => {
    const values = templateValues({ full_name: "Jane Smith", company: "Acme Ltd", website: "acme.co.uk" }, "Sarah");
    expect(renderTemplate("Hi {first_name} at {company} ({website}) - {caller_name}", values)).toBe(
      "Hi Jane at Acme Ltd (acme.co.uk) - Sarah",
    );
  });
  it("leaves unknown placeholders untouched", () => {
    expect(renderTemplate("Hi {nickname}", templateValues({ full_name: "Jane" }, null))).toBe("Hi {nickname}");
  });
});

describe("canSendLeadEmail", () => {
  it("lets team members email only their own leads", () => {
    expect(canSendLeadEmail("member", true)).toBe(true);
    expect(canSendLeadEmail("member", false)).toBe(false);
  });
  it("lets admins and Team Leaders email any lead", () => {
    expect(canSendLeadEmail("admin", false)).toBe(true);
    expect(canSendLeadEmail("senior_consultant", false)).toBe(true);
  });
  it("lets HR / Quality consultants email only their assigned leads", () => {
    expect(canSendLeadEmail("hr_consultant", true)).toBe(true);
    expect(canSendLeadEmail("hr_consultant", false)).toBe(false);
  });
});

describe("matchReplies", () => {
  const threads = new Map([["t1", { leadId: "lead-1" }]]);
  it("matches inbox replies to sent threads", () => {
    const r = matchReplies([{ id: "m2", threadId: "t1", labelIds: ["INBOX", "UNREAD"] }], threads);
    expect(r.map((x) => x.sent.leadId)).toEqual(["lead-1"]);
  });
  it("ignores the inbox's own outgoing messages and unrelated threads", () => {
    const r = matchReplies(
      [
        { id: "m1", threadId: "t1", labelIds: ["SENT"] },
        { id: "m3", threadId: "other", labelIds: ["INBOX"] },
      ],
      threads,
    );
    expect(r).toEqual([]);
  });
});

describe("stripQuoted", () => {
  it("keeps only the new reply text", () => {
    expect(stripQuoted("Yes please call me.\n\nOn Mon, 26 Oct 2026 at 10:00, Sarah <a@b.com> wrote:\n> Hi")).toBe(
      "Yes please call me.",
    );
  });
  it("also drops a quote header Gmail wrapped over two lines", () => {
    expect(stripQuoted("Interested.\n\nOn Mon, 26 Oct 2026 at 09:55, Serving Foxes\n<funding@x.co.uk> wrote:\n> Hi")).toBe("Interested.");
  });
});

describe("templateChoices", () => {
  const t = (id: string, kind: string, sort_order: number) => ({ id, kind, sort_order, created_at: "2026-10-01T00:00:00Z" });
  const templates = [t("f2", "funding", 2), t("e1", "energy", 1), t("f1", "funding", 1), t("f3", "funding", 3)];

  it("lists only that inbox's templates in admin order", () => {
    expect(templateChoices(templates, "funding", []).map((c) => c.template.id)).toEqual(["f1", "f2", "f3"]);
    expect(templateChoices(templates, "energy", []).map((c) => c.template.id)).toEqual(["e1"]);
  });

  it("marks templates already sent to the lead so each goes only once", () => {
    const choices = templateChoices(templates, "funding", [{ template_id: "f1", sent_at: "2026-10-20T10:00:00Z" }]);
    expect(choices.map((c) => c.sentAt)).toEqual(["2026-10-20T10:00:00Z", null, null]);
    expect(firstUnsent(choices)?.id).toBe("f2");
  });

  it("allows unlimited follow-ups until every template has been sent", () => {
    const sent = ["f1", "f2", "f3"].map((id) => ({ template_id: id, sent_at: "2026-10-20T10:00:00Z" }));
    expect(firstUnsent(templateChoices(templates, "funding", sent))).toBeNull();
  });

  it("moves Awaiting approval from follow-up 1 to follow-up 2 after the first is sent", () => {
    const approvalTemplates = [
      { ...t("a2", "funding", 91), name: APPROVAL_FOLLOW_UP_TEMPLATES[1], owner_id: null },
      { ...t("other", "funding", 1), name: "General", owner_id: null },
      { ...t("a1", "funding", 90), name: APPROVAL_FOLLOW_UP_TEMPLATES[0], owner_id: null },
    ];
    const initial = namedTemplateChoices(templateChoices(approvalTemplates, "funding", []), APPROVAL_FOLLOW_UP_TEMPLATES);
    expect(initial.map(choice => choice.template.id)).toEqual(["a1", "a2"]);
    expect(firstUnsent(initial)?.id).toBe("a1");
    const afterFirst = namedTemplateChoices(templateChoices(approvalTemplates, "funding", [{ template_id: "a1", sent_at: "2026-12-06T10:00:00Z" }]), APPROVAL_FOLLOW_UP_TEMPLATES);
    expect(firstUnsent(afterFirst)?.id).toBe("a2");
  });
});
