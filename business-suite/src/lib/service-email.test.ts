import { describe, expect, it } from "vitest";
import { defaultServiceSubject, FUNDING_PROPOSAL_URL, parseServiceEmail, renderServiceEmail, serviceSenderOverride, SERVICE_OPTIONS } from "./service-email";

describe("service email", () => {
  it('preserves the chosen business type through server input validation', () => {
    for (const option of SERVICE_OPTIONS) {
      expect(parseServiceEmail({ service: option.id, amount: '40000', businessType: 'construction' }).businessType, option.id).toBe('construction');
      expect(() => parseServiceEmail({ service: option.id, amount: '40000', businessType: 'unknown' as 'construction' })).toThrow('Choose a listed business type.');
    }
  });
  it('still requires a funding amount when a business type is selected', () => {
    expect(() => parseServiceEmail({ service: 'business_funding', businessType: 'construction' })).toThrow('Enter the funding amount.');
    expect(() => parseServiceEmail({ service: 'cash_flow_funding', businessType: 'hotel' })).toThrow('Enter the funding amount.');
  });
  it('offers General without requiring an amount and keeps the configured Funding sender', () => {
    expect(parseServiceEmail({ service: 'general' }).service).toBe('general');
    expect(serviceSenderOverride('funding', 'general')).toBeNull();
    expect(SERVICE_OPTIONS.some(option => option.id === 'general')).toBe(true);
  });
  it('places the requested funding proposal at the bottom of General', () => {
    const email = renderServiceEmail(parseServiceEmail({ service: 'general' }), 'Sanx', false, { company: 'SF', callerName: 'Alex' });
    expect(email.subject).toBe('Express Business funding options for SF');
    expect(email.body.endsWith(FUNDING_PROPOSAL_URL)).toBe(true);
  });
  it("previews an incomplete funding draft without allowing it to send", () => {
    const draft = { service: 'business_funding' as const, amount: '' };
    expect(renderServiceEmail(draft, 'Darren', true).body).toContain('£[amount]');
    expect(() => parseServiceEmail(draft)).toThrow();
    expect(() => renderServiceEmail(draft, 'Darren')).toThrow();
  });
  it("uses first name and chosen funding amount", () => {
    const e = renderServiceEmail(parseServiceEmail({ service: "business_funding", amount: "40000" }), "Darren");
    expect(e.body).toContain("Dear Darren,");
    expect(e.body).toContain("applying for £40,000 for working capital.");
    expect(e.body).toContain(FUNDING_PROPOSAL_URL);
    expect(e.body.trimEnd().endsWith(FUNDING_PROPOSAL_URL)).toBe(true);
    expect(e.body.indexOf(FUNDING_PROPOSAL_URL)).toBeGreaterThan(e.body.indexOf("Kind regards"));
    expect(e.body.indexOf(FUNDING_PROPOSAL_URL)).toBeGreaterThan(e.body.indexOf("https://servingfoxes.co.uk/"));
  });
  it("requires an amount for funding services", () => expect(() => parseServiceEmail({ service: "cash_flow_funding" })).toThrow());
  it("adds the funding proposal for funding services only", () => {
    for (const option of SERVICE_OPTIONS) {
      const e = renderServiceEmail(parseServiceEmail({ service: option.id, amount: "40000" }), "Darren");
      if (option.funding || option.id === 'general') expect(e.body, option.id).toContain(FUNDING_PROPOSAL_URL);
      else expect(e.body, option.id).not.toContain(FUNDING_PROPOSAL_URL);
    }
    expect(SERVICE_OPTIONS.filter((o) => o.funding).map((o) => o.id)).toEqual(["business_funding", "cash_flow_funding"]);
  });
  it("replaces the amount line for other services", () => {
    const e = renderServiceEmail(parseServiceEmail({ service: "payment_solutions", amount: "5" }), "Ann");
    expect(e.body).toContain("progressing your payment solutions application.");
    expect(e.body).not.toContain("£");
    expect(e.body).not.toContain(FUNDING_PROPOSAL_URL);
  });
  it("changes the subject when the service changes", () => {
    const funding = renderServiceEmail(parseServiceEmail({ service: "business_funding", amount: "40000" }), "Darren");
    const payments = renderServiceEmail(parseServiceEmail({ service: "payment_solutions" }), "Darren");
    const account = renderServiceEmail(parseServiceEmail({ service: "business_account" }), "Darren");
    expect(funding.subject).toBe("Your business funding application – Serving Foxes");
    expect(payments.subject).toBe("Your payment solutions application – Serving Foxes");
    expect(account.subject).toBe("Your business bank account application – Serving Foxes");
    expect(new Set([funding.subject, payments.subject, account.subject]).size).toBe(3);
  });
  it("keeps an edited subject and falls back to the service default when blank", () => {
    expect(renderServiceEmail(parseServiceEmail({ service: "energy", subject:  "  Your energy review  " }), "Ann").subject).toBe("Your energy review");
    expect(renderServiceEmail(parseServiceEmail({ service: "energy", subject: "   " }), "Ann").subject).toBe(defaultServiceSubject("energy"));
    expect(() => parseServiceEmail({ service: "energy", subject: "two\nlines" })).toThrow();
    expect(() => parseServiceEmail({ service: "energy", subject: "x".repeat(201) })).toThrow();
  });
});
