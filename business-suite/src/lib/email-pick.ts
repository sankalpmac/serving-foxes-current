// Shared rules for choosing which scraped email goes onto a lead.

const REAL_EMAIL = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i;
const PREFERRED = ["info", "contact", "hello", "sales", "office", "enquiries", "enquiry", "inquiries", "admin", "team", "mail"];
const AVOID = /^(no-?reply|donotreply|privacy|abuse|postmaster|webmaster|gdpr|legal|dpo|jobs|careers|hr|press|media|billing|accounts?)$/i;

export function isRealEmail(e: string | null | undefined): boolean {
  return REAL_EMAIL.test((e ?? "").trim());
}

function hostOf(website: string | null | undefined): string {
  if (!website) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`);
    return u.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

/** Best email for a lead: own domain first, then generic inboxes, avoiding no-reply/legal style addresses. */
export function pickBestEmail(emails: string[], website?: string | null): string | null {
  const list = emails.map((e) => e.trim().toLowerCase()).filter(isRealEmail);
  if (!list.length) return null;
  const host = hostOf(website);
  const root = host.split(".").slice(-2).join(".");
  const score = (e: string) => {
    const [local = "", domain = ""] = e.split("@");
    let s = 0;
    if (host && (domain === host || domain.endsWith(`.${root}`) || domain === root)) s += 100;
    const p = PREFERRED.indexOf(local);
    if (p >= 0) s += 50 - p;
    if (AVOID.test(local)) s -= 80;
    return s;
  };
  return [...list].sort((a, b) => score(b) - score(a))[0] ?? null;
}

/** A lead's existing email is never overwritten when it is a real email. */
export function shouldWriteEmail(current: string | null | undefined): boolean {
  return !isRealEmail(current);
}
