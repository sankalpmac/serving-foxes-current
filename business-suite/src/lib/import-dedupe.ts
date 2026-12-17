import { phoneKey } from "@/lib/duplicates";

export type ImportDupeStats = {
  total: number;
  /** Phone not in Leads and not repeated inside the file. */
  newCount: number;
  /** Phone already belongs to an existing lead. */
  existing: number;
  /** Extra rows inside the file sharing a phone with an earlier row. */
  repeated: number;
  /** Rows with no usable phone number. */
  noPhone: number;
};

/**
 * Counts how a CSV's rows relate to existing leads before importing.
 * `phones` is one raw phone value per CSV row; `existingKeys` is the set of
 * normalized phone keys already present in Leads (from the existing_phones RPC).
 * A row repeated in the file AND already in Leads counts as existing, not repeated.
 */
export function countImportDuplicates(
  phones: (string | null)[],
  existingKeys: Set<string>,
): ImportDupeStats {
  const seen = new Set<string>();
  const stats: ImportDupeStats = { total: phones.length, newCount: 0, existing: 0, repeated: 0, noPhone: 0 };
  for (const raw of phones) {
    const key = phoneKey(raw);
    if (!key) {
      stats.noPhone += 1;
      continue;
    }
    if (existingKeys.has(key)) {
      stats.existing += 1;
      continue;
    }
    if (seen.has(key)) {
      stats.repeated += 1;
      continue;
    }
    seen.add(key);
    stats.newCount += 1;
  }
  return stats;
}
