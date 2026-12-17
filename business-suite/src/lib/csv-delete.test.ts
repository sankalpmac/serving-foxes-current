import { describe, expect, it } from "vitest";
import { csvDeleteCount } from "./csv-delete";

describe("csvDeleteCount", () => {
  it("excludes shared leads (they only lose the tag)", () => {
    expect(csvDeleteCount({ total: 100, shared: 30, protected: 0 })).toBe(70);
  });
  it("excludes protected leads", () => {
    expect(csvDeleteCount({ total: 100, shared: 0, protected: 5 })).toBe(95);
  });
});
