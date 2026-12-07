import { describe, expect, it } from "vitest";
import { anonymizeAfterDays, DEFAULT_ANONYMIZE_AFTER_DAYS, dueBefore, placeholderFor } from "./rule";

describe("anonymize rule", () => {
  it("defaults to one year and accepts a positive whole number of days", () => {
    expect(DEFAULT_ANONYMIZE_AFTER_DAYS).toBe(365);
    expect(anonymizeAfterDays(undefined)).toBe(365);
    expect(anonymizeAfterDays("30")).toBe(30);
    for (const bad of ["", "0", "-5", "1.5", "abc"]) expect(anonymizeAfterDays(bad)).toBe(365);
  });

  it("counts back from now", () => {
    expect(dueBefore(new Date("2026-12-10T00:00:00Z"), 365).toISOString()).toBe("2025-12-10T00:00:00.000Z");
  });

  it("builds placeholders from the id alone, unique per User and clearly not real", () => {
    const a = placeholderFor("abc");
    expect(a).toEqual({ firstName: "Deleted", lastName: "User", username: "deleted-abc", email: "deleted-abc@anonymized.invalid" });
    expect(placeholderFor("xyz").email).not.toBe(a.email);
  });
});
