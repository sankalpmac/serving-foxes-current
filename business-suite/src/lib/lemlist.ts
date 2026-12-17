import { stripQuoted } from "@/lib/lead-email";

/** Name of the CMS tag (CSV group) every lead that replied in lemlist gets. */
export const LEMLIST_TAG = "lemlist";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(text: string) {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const n = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : match;
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

/** Turns an email's HTML into readable plain text (no styles, scripts or tags). */
export function htmlToText(html: string) {
  let t = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(head|style|script|title|xml)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  t = decodeEntities(t).replace(/\u00a0/g, " ");
  return t
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The new part of a reply: drops the quoted earlier email and the platform's tracking bits. */
export function replyText(html: string | null | undefined) {
  if (!html) return "";
  // Gmail / Outlook / Apple quote markers in HTML: cut everything from there.
  const cut = html.search(/<div[^>]*class="?[^">]*gmail_quote|<blockquote|<div[^>]*id="?(divRplyFwdMsg|appendonsend)|<div[^>]*style="[^"]*border-top:\s*solid\s*#E1E1E1/i);
  const own = cut > 0 ? html.slice(0, cut) : html;
  return stripQuoted(htmlToText(own));
}

/** Plain text typed in the CMS → safe HTML for the lemlist inbox. */
export function plainToHtml(text: string) {
  const esc = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return esc
    .split(/\n{2,}/)
    .map((para) => `<p>${para.replace(/\n/g, "<br>")}</p>`)
    .join("");
}

export type LemlistActivity = {
  _id: string;
  type?: string;
  createdAt: string;
  leadEmail?: string | null;
  fromEmail?: string | null;
  leadFirstName?: string | null;
  leadLastName?: string | null;
  leadCompanyName?: string | null;
  leadId?: string | null;
  contactId?: string | null;
  campaignId?: string | null;
  name?: string | null;
  subject?: string | null;
  messagePreview?: string | null;
  sendUserId?: string | null;
  sendUserEmail?: string | null;
  sendUserMailboxId?: string | null;
  lead?: { variables?: Record<string, unknown> } | null;
};

function str(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** The person who replied: the lemlist lead's email first, the From address otherwise. */
export function replierEmail(a: LemlistActivity) {
  return (str(a.leadEmail) ?? str(a.fromEmail) ?? "").toLowerCase();
}

/** Lead fields for a brand-new CMS lead created from a lemlist reply. */
export function leadFromActivity(a: LemlistActivity) {
  const v = a.lead?.variables ?? {};
  const email = replierEmail(a);
  const first = str(a.leadFirstName) ?? str(v["firstName"]);
  const last = str(a.leadLastName) ?? str(v["lastName"]);
  const company = str(a.leadCompanyName) ?? str(v["companyName"]);
  const domain = str(v["companyDomain"]) ?? str(v["companyWebsite"]);
  return {
    full_name: [first, last].filter(Boolean).join(" ") || company || email,
    email: email || null,
    phone: str(v["phone"]),
    company,
    job_title: str(v["jobTitle"]),
    website: domain,
  };
}

/** Oldest first, without replies already saved, capped per run so each check stays quick. */
export function pickNewReplies(activities: LemlistActivity[], known: Set<string>, max: number) {
  const fresh = activities
    .filter((a) => a.type === undefined || a.type === "emailsReplied")
    .filter((a, i, all) => !known.has(a._id) && all.findIndex((b) => b._id === a._id) === i)
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
  return { batch: fresh.slice(0, max), remaining: Math.max(0, fresh.length - max) };
}
