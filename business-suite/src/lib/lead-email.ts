import type { AppRole } from "@/lib/roles";

export type LeadEmailKind = "funding" | "energy";
export const LEAD_EMAIL_KINDS: LeadEmailKind[] = ["funding", "energy"];
export const LEAD_EMAIL_LABEL: Record<LeadEmailKind, string> = { funding: "Funding", energy: "Energy" };

export function parseCustomEmail(subject: unknown, body: unknown) {
  if (typeof subject !== "string" || !subject.trim()) throw new Error("Write an email subject.");
  if(subject.length>998)throw new Error("Keep the subject under 999 characters.");
  if (/[\r\n]/.test(subject)) throw new Error("The subject must be a single line.");
  if (typeof body !== "string" || !body.trim()) throw new Error("Write an email message.");
  if(body.length>50000)throw new Error("Keep the message under 50,001 characters.");
  return { subject: subject.trim(), body: body.trim() };
}

export const TEMPLATE_FIELDS = ["first_name", "name", "company", "website", "caller_name"] as const;

export const DEFAULT_TEMPLATES: Record<LeadEmailKind, { subject: string; body: string }> = {
  funding: {
    subject: "Funding options for {company}",
    body:
      "Hi {first_name},\n\nThanks for taking the time to speak with us. As mentioned, we help businesses like {company} find the right funding.\n\nWould you be open to a quick chat this week?\n\nKind regards,\n{caller_name}\nServing Foxes",
  },
  energy: {
    subject: "Lowering energy costs for {company}",
    body:
      "Hi {first_name},\n\nThanks for your time today. We help businesses like {company} review their energy contracts and cut costs.\n\nWould you like us to send over a free comparison?\n\nKind regards,\n{caller_name}\nServing Foxes",
  },
};

export type TemplateLead = { full_name?: string | null; company?: string | null; website?: string | null };

export function templateValues(lead: TemplateLead, callerName: string | null | undefined): Record<string, string> {
  const name = (lead.full_name ?? "").trim();
  return {
    first_name: name.split(/\s+/)[0] || "there",
    name: name || "there",
    company: (lead.company ?? "").trim() || name || "your business",
    website: (lead.website ?? "").trim(),
    caller_name: (callerName ?? "").trim() || "The Serving Foxes team",
  };
}

/** Replaces {field} placeholders; unknown placeholders are left untouched. */
export function renderTemplate(template: string, values: Record<string, string>) {
  return template.replace(/\{\s*(\w+)\s*\}/g, (match, key: string) => values[key] ?? match);
}

/** Team members email their own assigned leads; admins and Team Leaders any lead; HR never. */
export function canSendLeadEmail(role: AppRole, isAssignedToMe: boolean) {
  if (role === "admin" || role === "senior_consultant") return true;
  return isAssignedToMe;
}

export type InboxMessage = { id: string; threadId: string; labelIds?: string[] };

/**
 * Keeps only new inbox messages that belong to a thread we started from the
 * platform; messages the inbox sent itself (SENT label) are never replies.
 */
export function matchReplies<T>(messages: InboxMessage[], threads: Map<string, T>) {
  const seen = new Set<string>();
  const out: { message: InboxMessage; sent: T }[] = [];
  for (const m of messages) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    if (m.labelIds?.includes("SENT") || m.labelIds?.includes("DRAFT")) continue;
    const sent = threads.get(m.threadId);
    if (sent) out.push({ message: m, sent });
  }
  return out;
}

/** Drops the quoted original ("On … wrote:" — even when wrapped — and "> " lines) from a reply. */
export function stripQuoted(text: string) {
  let t = text.replace(/\r\n/g, "\n");
  const header = /(^|\n)[ \t]*On [^\n]*(?:\n[^\n]*){0,2}?wrote:[ \t]*(\n|$)/.exec(t);
  if (header) t = t.slice(0, header.index);
  const lines = t.split("\n");
  const out: string[] = [];
  for (const line of lines) {
    if (/^-{2,}\s*Original Message/i.test(line.trim())) break;
    if (/^From: .+/.test(line.trim()) && out.length > 0) break;
    if (line.startsWith(">")) continue;
    out.push(line);
  }
  return out.join("\n").trim();
}

export function isLikelyEmail(value: string | null | undefined) {
  return Boolean(value && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()));
}

export type TemplateOption = { id: string; kind: string; sort_order: number; created_at: string };

/** Templates of one inbox in admin order, marking which were already sent to this lead (each goes once). */
export function templateChoices<T extends TemplateOption>(
  templates: T[],
  kind: LeadEmailKind,
  sent: { template_id: string | null; sent_at: string }[],
) {
  const sentAt = new Map<string, string>();
  for (const s of sent) if (s.template_id && !sentAt.has(s.template_id)) sentAt.set(s.template_id, s.sent_at);
  return templates
    .filter((t) => t.kind === kind)
    .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at))
    .map((t) => ({ template: t, sentAt: sentAt.get(t.id) ?? null }));
}

/** Restrict a guided follow-up to its exact shared templates, in the intended order. */
export function namedTemplateChoices<T extends { name: string; owner_id?: string | null }>(
  choices: { template: T; sentAt: string | null }[],
  names?: readonly string[],
) {
  if (!names) return choices;
  return names.flatMap((name) => choices.filter((choice) => choice.template.owner_id === null && choice.template.name === name));
}

/** The first template not yet sent to the lead, or null when every one has gone. */
export function firstUnsent<T extends TemplateOption>(choices: { template: T; sentAt: string | null }[]) {
  return choices.find((c) => !c.sentAt)?.template ?? null;
}
