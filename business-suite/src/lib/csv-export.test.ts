import { describe, expect, it } from "vitest";

import { toCsv } from "./csv-export";

describe("csv export", () => {
  it("quotes cells and escapes inner quotes", () => {
    expect(toCsv([["a", 'say "hi"'], [1, null]])).toBe('"a","say ""hi"""\n"1",""');
  });
});
