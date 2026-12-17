/**
 * Leads that must never be deleted: anyone with a follow-up scheduled in the
 * future, or whose latest call outcome is Interested or Callback. The same
 * rule is enforced by a database trigger (guard_lead_delete); these helpers
 * mirror it so the UI can disable/delete-proof actions before hitting the DB.
 */

export const PROTECTED_OUTCOMES = ["interested", "callback"] as const;

type GuardedLead = {
  follow_up_at?: string | null;
  last_call_outcome?: string | null;
};

/** Why a lead cannot be deleted, or null when deletion is allowed. */
export function leadDeleteBlockReason(
  lead: GuardedLead,
  now: Date = new Date(),
): string | null {
  if (lead.follow_up_at) {
    const t = new Date(lead.follow_up_at).getTime();
    if (!Number.isNaN(t) && t > now.getTime()) {
      return "Has a future follow-up scheduled — clear the follow-up first.";
    }
  }
  const outcome = lead.last_call_outcome?.toLowerCase() ?? "";
  if ((PROTECTED_OUTCOMES as readonly string[]).includes(outcome)) {
    return `Latest call outcome is "${lead.last_call_outcome}" — log a new outcome first.`;
  }
  return null;
}

/** Split leads into deletable ones and protected ones (with their reasons). */
export function splitByDeleteGuard<T extends GuardedLead>(
  leads: T[],
  now: Date = new Date(),
): { deletable: T[]; protectedLeads: { lead: T; reason: string }[] } {
  const deletable: T[] = [];
  const protectedLeads: { lead: T; reason: string }[] = [];
  for (const lead of leads) {
    const reason = leadDeleteBlockReason(lead, now);
    if (reason) protectedLeads.push({ lead, reason });
    else deletable.push(lead);
  }
  return { deletable, protectedLeads };
}
