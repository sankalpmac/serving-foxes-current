import { describe, expect, it } from "vitest";

import { pickBestEmail, shouldWriteEmail } from "./email-pick";

describe("pickBestEmail", () => {
  it("prefers the site's own domain over others", () => {
    expect(pickBestEmail(["bob@gmail.com", "jane@acme.com"], "https://www.acme.com")).toBe("jane@acme.com");
  });
  it("prefers info@ over a personal address on the same domain", () => {
    expect(pickBestEmail(["jane@acme.com", "info@acme.com"], "acme.com")).toBe("info@acme.com");
  });
  it("avoids no-reply addresses", () => {
    expect(pickBestEmail(["noreply@acme.com", "jane@acme.com"], "acme.com")).toBe("jane@acme.com");
  });
  it("returns null when nothing is usable", () => {
    expect(pickBestEmail([], "acme.com")).toBeNull();
  });
});

describe("shouldWriteEmail", () => {
  it("does not overwrite a real email", () => {
    expect(shouldWriteEmail("owner@acme.com")).toBe(false);
  });
  it("overwrites a business name stored in the email column", () => {
    expect(shouldWriteEmail("Acme Plumbing Ltd")).toBe(true);
  });
  it("writes when the email column is empty", () => {
    expect(shouldWriteEmail(null)).toBe(true);
  });
});
