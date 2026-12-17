import { describe, expect, it } from "vitest";
import {
  BULK_DELETE_CONFIRM_WORD,
  BULK_DELETE_STEP_COUNT,
  bulkDeleteStepLabel,
  isBulkDeleteConfirmed,
} from "./bulk-delete";

describe("isBulkDeleteConfirmed", () => {
  it("accepts the confirmation word in any case and with stray spaces", () => {
    expect(isBulkDeleteConfirmed("DELETE")).toBe(true);
    expect(isBulkDeleteConfirmed("delete")).toBe(true);
    expect(isBulkDeleteConfirmed("  Delete  ")).toBe(true);
  });
  it("rejects anything else, including near-misses and blanks", () => {
    expect(isBulkDeleteConfirmed("")).toBe(false);
    expect(isBulkDeleteConfirmed("yes")).toBe(false);
    expect(isBulkDeleteConfirmed("DELETEX")).toBe(false);
    expect(isBulkDeleteConfirmed("DEL ET E")).toBe(false);
  });
});

describe("bulk delete confirmations", () => {
  it("always asks for three confirmations", () => {
    expect(BULK_DELETE_STEP_COUNT).toBe(3);
    expect(bulkDeleteStepLabel(1)).toBe("Step 1 of 3");
    expect(bulkDeleteStepLabel(3)).toBe("Step 3 of 3");
  });
  it("the word to type is DELETE", () => {
    expect(BULK_DELETE_CONFIRM_WORD).toBe("DELETE");
  });
});
