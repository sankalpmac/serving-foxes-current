import { describe, expect, it } from "vitest";

import { countImportDuplicates } from "@/lib/import-dedupe";
import { phoneKey } from "@/lib/duplicates";

describe("countImportDuplicates", () => {
  it("counts new, existing, repeated and phoneless rows", () => {
    const existing = new Set([phoneKey("07700900123")!]);
    const stats = countImportDuplicates(
      [
        "07700900123", // existing
        "+44 7700 900123", // same number, still existing
        "020 7946 0001", // new
        "02079460001", // repeated in file
        "0303 123 7300", // new
        null, // no phone
        "abc", // no phone
      ],
      existing,
    );
    expect(stats).toEqual({ total: 7, newCount: 2, existing: 2, repeated: 1, noPhone: 2 });
  });

  it("treats UK formats as one number", () => {
    const stats = countImportDuplicates(["+44 7700 900123", "07700900123", "7700 900 123"], new Set());
    expect(stats.newCount).toBe(1);
    expect(stats.repeated).toBe(2);
  });

  it("counts everything as new when Leads has no matching phones", () => {
    const stats = countImportDuplicates(["07700900123", "07700900456"], new Set());
    expect(stats).toEqual({ total: 2, newCount: 2, existing: 0, repeated: 0, noPhone: 0 });
  });
});
