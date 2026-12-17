import { describe, expect, it } from "vitest";

import { htmlToText, leadFromActivity, pickNewReplies, plainToHtml, replierEmail, replyText } from "@/lib/lemlist";

describe("replyText", () => {
  it("keeps only the new reply and drops the quoted Gmail email", () => {
    const html =
      '<div dir="ltr">Yes, that would be helpful.<br><br>Jim</div><div class="gmail_quote"><div>On Thu, 30 Oct wrote:</div><blockquote>Hi Jim, funding?</blockquote></div>';
    expect(replyText(html)).toBe("Yes, that would be helpful.\n\nJim");
  });

  it("drops Outlook styles and the quoted original", () => {
    const html =
      '<html><head><style>p.MsoNormal{margin:0}</style></head><body><p class="MsoNormal">unsubscribe</p><div style="border:none;border-top:solid #E1E1E1 1.0pt"><p>From: Maria</p><p>funding for TECC</p></div></body></html>';
    expect(replyText(html)).toBe("unsubscribe");
  });

  it("returns empty text for a missing message", () => {
    expect(replyText(null)).toBe("");
  });
});

describe("htmlToText", () => {
  it("decodes entities", () => {
    expect(htmlToText("j&#39;adore &amp; more&nbsp;here")).toBe("j'adore & more here");
  });
});

describe("plainToHtml", () => {
  it("escapes tags so a typed reply can't inject HTML", () => {
    expect(plainToHtml("Hi <b>Jim</b>\nthanks\n\nBye")).toBe("<p>Hi &lt;b&gt;Jim&lt;/b&gt;<br>thanks</p><p>Bye</p>");
  });
});

describe("lemlist leads", () => {
  const activity = {
    _id: "act_1",
    createdAt: "2026-10-30T13:17:15.000Z",
    leadEmail: "Peter@TECC.ltd",
    fromEmail: "other@tecc.ltd",
    leadFirstName: "Peter",
    leadLastName: "McCallum",
    leadCompanyName: "TECC Ltd",
    lead: { variables: { phone: "+441292560369", jobTitle: "MD", companyDomain: "tecc.ltd" } },
  };

  it("matches on the lemlist lead's email, lower-cased", () => {
    expect(replierEmail(activity)).toBe("peter@tecc.ltd");
  });

  it("builds a new lead from the lemlist details", () => {
    expect(leadFromActivity(activity)).toEqual({
      full_name: "Peter McCallum",
      email: "peter@tecc.ltd",
      phone: "+441292560369",
      company: "TECC Ltd",
      job_title: "MD",
      website: "tecc.ltd",
    });
  });

  it("falls back to the company, then the email, for the lead name", () => {
    expect(leadFromActivity({ _id: "a", createdAt: "", leadEmail: "x@y.com", leadCompanyName: "Y Ltd" }).full_name).toBe("Y Ltd");
    expect(leadFromActivity({ _id: "a", createdAt: "", leadEmail: "x@y.com" }).full_name).toBe("x@y.com");
  });
});

describe("pickNewReplies", () => {
  const acts = [
    { _id: "c", createdAt: "2026-10-30T13:00:00Z", type: "emailsReplied" },
    { _id: "a", createdAt: "2026-10-30T07:00:00Z", type: "emailsReplied" },
    { _id: "b", createdAt: "2026-10-30T09:00:00Z", type: "emailsReplied" },
    { _id: "o", createdAt: "2026-10-30T08:00:00Z", type: "emailsOpened" },
  ];

  it("skips saved replies and other activity, oldest first, capped", () => {
    expect(pickNewReplies(acts, new Set(["a"]), 1)).toEqual({ batch: [acts[2]], remaining: 1 });
  });
});
