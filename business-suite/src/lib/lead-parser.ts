/** Lead Parser contract and the CRM save rule for imported CSV rows. */
export type ParserLeadInput = {
  name: string; number?: string; email?: string; phone?: string; website?: string; country?: string;
};
export type ParserResult = {
  company?: string | null; contact?: string | null; email?: string | null; phone?: string | null;
  phone_e164?: string | null; phone_type?: string | null; ch_status?: string | null;
  ch_number?: string | null; score?: number | string | null; route?: string | null;
  reason?: string | null; how_to_fix?: string | null;
};
export type ParserExclusion = "no_number" | "not_active";
export const EXCLUSION_LABEL: Record<ParserExclusion, string> = {
  no_number: "No usable phone number",
  not_active: "Company not Active on Companies House",
};
export const PARSER_CHUNK = 25;

/** Saved only with a usable phone (any type) AND Companies House status exactly "Active". */
export function parserDecision(r: ParserResult | null | undefined): { keep: true } | { keep: false; reason: ParserExclusion } {
  if (!r || !String(r.phone_e164 ?? "").trim()) return { keep: false, reason: "no_number" };
  if (String(r.ch_status ?? "") !== "Active") return { keep: false, reason: "not_active" };
  return { keep: true };
}

export function parserScore(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** Existing dated follow-ups and open call outcomes are never hidden by a failed parser check. */
export function parserArchiveDecision(result: ParserResult, lead: { follow_up_at: string | null; last_call_outcome: string | null }): boolean {
  const protectedLead = lead.follow_up_at !== null || ["callback", "interested", "busy"].includes((lead.last_call_outcome ?? "").trim().toLowerCase());
  return !parserDecision(result).keep && !protectedLead;
}
