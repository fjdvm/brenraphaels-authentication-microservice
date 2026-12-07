import { describe, expect, it } from "vitest";

import { cleanRemark, parseDeactivation, parseManilaLocal, REMARK_MAX_LENGTH } from "./cutoff";

const now = new Date("2026-12-10T02:00:00Z");
const ok = { reason: "Suspended", remark: "Pending review of a cash count variance.", when: "now" };

describe("parseDeactivation", () => {
  it("accepts Suspended or Other, with a remark, now", () => {
    expect(parseDeactivation(ok, now)).toEqual({ ok: true, value: { reason: "Suspended", remark: ok.remark, cutOffAt: null } });
    expect(parseDeactivation({ ...ok, reason: "Other" }, now).ok).toBe(true);
  });

  it("leaves HRMS's reasons to HRMS", () => {
    for (const reason of ["Resigned", "Terminated", "AWOL", "", undefined]) expect(parseDeactivation({ ...ok, reason }, now).ok).toBe(false);
  });

  it("requires a remark, up to 300 characters", () => {
    expect(parseDeactivation({ ...ok, remark: "   " }, now)).toEqual({ ok: false, error: "Enter a remark explaining why this account is being deactivated." });
    expect(parseDeactivation({ ...ok, remark: undefined }, now).ok).toBe(false);
    expect(parseDeactivation({ ...ok, remark: "a".repeat(REMARK_MAX_LENGTH) }, now).ok).toBe(true);
    expect(parseDeactivation({ ...ok, remark: "a".repeat(REMARK_MAX_LENGTH + 1) }, now)).toEqual({ ok: false, error: "Use 300 characters or fewer for the remark." });
  });

  it("keeps the remark to letters, numbers and basic punctuation, as one line", () => {
    expect(parseDeactivation({ ...ok, remark: "Line one\n\nline  two" }, now)).toMatchObject({ value: { remark: "Line one line two" } });
    for (const remark of ["<script>alert(1)</script>", "bad\u0000byte", "emoji 😀", "a_b", "x = y"]) {
      expect(parseDeactivation({ ...ok, remark }, now).ok).toBe(false);
    }
    expect(parseDeactivation({ ...ok, remark: "Peñafrancia’s till: short by ₱500? (see #12)" }, now).ok).toBe(false);
    expect(parseDeactivation({ ...ok, remark: "Peñafrancia's till: short by 500, see #12 (cash count)." }, now).ok).toBe(true);
  });

  it("reads a later moment as Manila time, and refuses a past or malformed one", () => {
    // 6:00 PM in Manila is 10:00 UTC.
    expect(parseDeactivation({ ...ok, when: "2026-12-12T18:00" }, now)).toMatchObject({ ok: true, value: { cutOffAt: new Date("2026-12-12T10:00:00Z") } });
    expect(parseDeactivation({ ...ok, when: "2026-12-10T10:00" }, now)).toEqual({ ok: false, error: "Choose a date and time in the future." });
    expect(parseDeactivation({ ...ok, when: "2026-12-10T09:00" }, now).ok).toBe(false);
    for (const when of ["", "tomorrow", "2026-13-40T99:99", undefined]) expect(parseDeactivation({ ...ok, when }, now).ok).toBe(false);
  });
});

describe("helpers", () => {
  it("parses Manila wall-clock time as UTC+8", () => {
    expect(parseManilaLocal("2026-12-31T23:59")?.toISOString()).toBe("2026-12-31T15:59:00.000Z");
    expect(parseManilaLocal("nope")).toBeNull();
  });

  it("collapses whitespace in a remark", () => {
    expect(cleanRemark("  a \n b\t c ")).toBe("a b c");
    expect(cleanRemark(42)).toBe("");
  });
});
