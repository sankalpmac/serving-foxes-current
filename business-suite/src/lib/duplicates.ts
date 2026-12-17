import { leadDeleteBlockReason } from "@/lib/lead-delete-guard";

type DupLead = { id: string; follow_up_at?: string | null; last_call_outcome?: string | null };

/**
 * UK phone key: digits only, last 10 digits. So "+44 7700 900123",
 * "07700900123" and "7700 900 123" are one number. Mirrors norm_phone() in the DB.
 */
export function phoneKey(p: string | null | undefined): string | null {
  const d = (p ?? "").replace(/\D/g, "");
  return d.length >= 7 ? d.slice(-10) : null;
}

/** Keep one copy; every other copy is deleted unless it is protected. */
export function planKeep<T extends DupLead>(leads: T[], keepId: string, now = new Date()) {
  const toDelete: T[] = [];
  const blocked: { lead: T; reason: string }[] = [];
  for (const l of leads) {
    if (l.id === keepId) continue;
    const reason = leadDeleteBlockReason(l, now);
    if (reason) blocked.push({ lead: l, reason });
    else toDelete.push(l);
  }
  return { toDelete, blocked };
}
