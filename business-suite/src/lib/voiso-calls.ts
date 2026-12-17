/**
 * Voiso call detail records (CDRs) → "real calls".
 * A real call is one the member dialled out, that was answered, where they actually
 * talked for at least 30 seconds and that didn't go to an IVR / automated menu.
 */
export const REAL_CALL_MIN_TALK_SECONDS = 30;

const DIALLED_SUBTYPES = new Set(["outbound", "click_to_call"]);

export type VoisoCdr = {
  id: string;
  type?: string;
  subtype?: string | null;
  disposition?: string | null;
  from?: { phone_number?: string | null } | null;
  to?: { phone_number?: string | null } | null;
  user?: { id?: number | string | null; email?: string | null } | null;
  data?: {
    end_reason?: string | null;
    durations?: { overall?: number | null; talk?: number | null; ivr?: number | null } | null;
  } | null;
  started_at: string;
  ended_at?: string | null;
};

/** True when the member dialled the call themselves (not an inbound call). */
export function isDialledCall(c: Pick<VoisoCdr, "subtype">): boolean {
  return DIALLED_SUBTYPES.has(String(c.subtype ?? ""));
}

export function isRealCall(c: VoisoCdr): boolean {
  if (!isDialledCall(c)) return false;
  if (c.disposition !== "answered") return false;
  const d = c.data?.durations ?? {};
  if ((d.ivr ?? 0) > 0) return false;
  if (c.data?.end_reason === "machine") return false; // answering machine / automated
  return (d.talk ?? 0) >= REAL_CALL_MIN_TALK_SECONDS;
}

/** Last 10 digits — mirrors norm_phone() in the database and phoneKey() in duplicates. */
export function cdrPhoneKey(n: string | null | undefined): string | null {
  const d = (n ?? "").replace(/\D/g, "");
  return d.length >= 7 ? d.slice(-10) : null;
}

export function cdrToRow(c: VoisoCdr) {
  const d = c.data?.durations ?? {};
  const to = c.to?.phone_number ?? null;
  return {
    id: c.id,
    started_at: c.started_at,
    ended_at: c.ended_at ?? null,
    subtype: c.subtype ?? null,
    disposition: c.disposition ?? null,
    end_reason: c.data?.end_reason ?? null,
    voiso_user_id: c.user?.id != null ? String(c.user.id) : null,
    voiso_user_email: c.user?.email ?? null,
    to_number: to,
    from_number: c.from?.phone_number ?? null,
    phone_key: isDialledCall(c) ? cdrPhoneKey(to) : cdrPhoneKey(c.from?.phone_number),
    talk_seconds: d.talk ?? 0,
    overall_seconds: d.overall ?? 0,
    ivr_seconds: d.ivr ?? 0,
    is_real: isRealCall(c),
  };
}
