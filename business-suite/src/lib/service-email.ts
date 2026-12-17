import { BUSINESS_TYPE_OPTIONS, businessFundingEmailSection, type BusinessTypeId } from './business-sector-funding';

/** "Service email": the fixed member-choosable email. Funding-type services ask for an amount. */
export const SERVICE_EMAIL_NAME = "Service email";
export const SERVICE_OPTIONS = [
  { id: "general", label: "General", funding: false, subject: "Express Business funding options for {company}" },
  { id: "business_funding", label: "Business funding", funding: true, subject: "Your business funding application – Serving Foxes" },
  { id: "cash_flow_funding", label: "Cash flow funding", funding: true, subject: "Your cash flow funding application – Serving Foxes" },
  { id: "payment_solutions", label: "Payment solutions", funding: false, subject: "Your payment solutions application – Serving Foxes" },
  { id: "pos", label: "POS", funding: false, subject: "Your POS application – Serving Foxes" },
  { id: "business_account", label: "Bank account opening", funding: false, subject: "Your business bank account application – Serving Foxes" },
  { id: "energy", label: "Business energy", funding: false, subject: "Your business energy application – Serving Foxes" },
] as const;
/** Non-funding service emails go out from this inbox; funding ones keep the Funding inbox. */
export const SERVICE_SENDER_EMAIL = "hello@servingfoxesglobal.com";
export function serviceSenderOverride(kind: string, id: string) {
  return kind === "funding" && id !== "general" && !serviceOption(id).funding ? SERVICE_SENDER_EMAIL : null;
}
export const FUNDING_PROPOSAL_URL = "https://servingfoxes.blankedge.co/__l5e/assets-v1/81dcdc7b-855c-481d-b71b-71c2ee482217/Serving_Foxes_-_Funding_Options_Proposal.pdf";
export type ServiceId = (typeof SERVICE_OPTIONS)[number]["id"];
export type ServiceEmailInput = { service: ServiceId; amount?: string; purpose?: string; subject?: string; businessType?: BusinessTypeId };

export function serviceOption(id: string) {
  const option = SERVICE_OPTIONS.find((o) => o.id === id);
  if (!option) throw new Error("Choose a service.");
  return option;
}

/** The subject shown in the editor for a service; it changes when the service changes. */
export function defaultServiceSubject(id: string) {
  return serviceOption(id).subject;
}

/** Validates and normalises the amount to "£40,000". */
export function formatAmount(raw: string | undefined) {
  const n = Number(String(raw ?? "").replace(/[£,\s]/g, ""));
  if (!Number.isFinite(n) || n <= 0 || n > 100_000_000) throw new Error("Enter the funding amount.");
  return `£${Math.round(n).toLocaleString("en-GB")}`;
}

/** Single-line subject, or the chosen service's own subject when left blank. */
function parseServiceSubject(raw: string | undefined, option: { subject: string }) {
  const value = String(raw ?? "").trim();
  if (!value) return option.subject;
  if (value.length > 200) throw new Error("Keep the subject under 201 characters.");
  if (/[\r\n]/.test(value)) throw new Error("The subject must be a single line.");
  return value;
}

export function parseServiceEmail(input: ServiceEmailInput): ServiceEmailInput {
  const option = serviceOption(input?.service);
  const subject = parseServiceSubject(input.subject, option);
  const businessType = input.businessType ? BUSINESS_TYPE_OPTIONS.find(type => type.id === input.businessType) : null;
  if (input.businessType && !businessType) throw new Error('Choose a listed business type.');
  const base = { service: option.id, subject, ...(businessType ? { businessType: businessType.id } : {}) };
  if (!option.funding) return base;
  const purpose = String(input.purpose ?? "").trim() || "working capital";
  if (purpose.length > 80 || /[\r\n]/.test(purpose)) throw new Error("Keep the funding purpose short.");
  return { ...base, amount: formatAmount(input.amount), purpose };
}

export function renderServiceEmail(input: ServiceEmailInput, firstName: string, preview = false, context: { company?: string; callerName?: string } = {}) {
  const option = serviceOption(input.service);
  const name = firstName.trim() || "there";
  if (option.id === "general") {
    const company = context.company?.trim() || "your business";
    const caller = context.callerName?.trim() || "Serving Foxes Team";
    const fundingOptions = input.businessType
      ? `For ${company}, the relevant funding options include:\n\n${businessFundingEmailSection(input.businessType)}`
      : `Business Loans & Growth Guarantee Scheme: Secured and unsecured funding from £10,000 up to £2 million to support expansion, hiring, or cash flow, including government-backed options.\n\nInvoice & Asset Finance: Unlock cash tied up in unpaid invoices or spread the cost of essential vehicles, machinery, and equipment.`;
    return {
      subject: (input.subject?.trim() || option.subject).replaceAll("{company}", company),
      body: `Dear ${name},

Thank you for your interest in Serving Foxes. We help UK businesses identify finance aligned with their priorities, from working capital to long-term growth.

With access to a panel of over 170 specialist and alternative lenders, we connect businesses with funding options suited to their goals. We do not charge a fee for our service.

${fundingOptions}

The next step is a focused 15-minute call to establish your funding requirements and discuss the most relevant options for your business.

Please book a convenient time here:
https://calendly.com/serving-foxes/energy-assessment-meet-serving-foxes-funding

Alternatively, reply with your preferred availability or call us on 02080979100.

Kind regards,

${caller}
Business Consultant

Serving Foxes

servingfoxes.co.uk

Funding options proposal: ${FUNDING_PROPOSAL_URL}`,
    };
  }
  const lower = option.id === "pos" ? "POS" : option.id === "business_account" ? "business bank account" : option.label.toLowerCase();
  const line = option.funding
    ? `As discussed on call with our adviser, we will be applying for ${preview && !input.amount?.trim() ? '£[amount]' : formatAmount(input.amount)} for ${input.purpose?.trim() || "working capital"}.`
    : `As discussed on call with our adviser, we will be progressing your ${lower} application.`;
  const team = option.funding ? "Business Funding Team" : `${(option.id === "business_account" ? "Business Account" : option.label).replace(/\b\w/g, (c) => c.toUpperCase())} Team`;
  const provider = option.funding ? "funding provider" : "provider";
  const proposal = option.funding ? `\n\nPlease see our funding options proposal attached here: ${FUNDING_PROPOSAL_URL}` : "";
  const businessType = input.businessType ? BUSINESS_TYPE_OPTIONS.find(type => type.id === input.businessType) : null;
  const businessContext = businessType
    ? option.funding
      ? `\n\nFor ${context.company?.trim() || 'your business'}, the relevant ${businessType.label.toLowerCase()} funding options include:\n\n${businessFundingEmailSection(businessType.id)}`
      : `\n\nWe will review your ${lower} requirements for ${context.company?.trim() || 'your business'}, with your ${businessType.label.toLowerCase()} operations in mind.`
    : '';
  return {
    subject: input.subject?.trim() || option.subject,
    body: `Dear ${name},

Thank you for choosing Serving Foxes to assist with your ${lower} application. ${line}${businessContext}

Depending on your business profile and the ${provider}'s requirements, additional information may be requested during the assessment process.

Reply confirm to get started for your application.

We look forward to assisting you with your current business requirements.

Kind regards,

${team}

Serving Foxes

https://servingfoxes.co.uk/${proposal}`,
  };
}
