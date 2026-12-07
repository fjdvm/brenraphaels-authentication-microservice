import { describe, expect, it } from "vitest";

import { describeCutOff, formatCutOffMoment, toCutOffView } from "./display";

const now = new Date("2026-12-01T00:00:00Z");

describe("describeCutOff", () => {
  it("shows nothing for a User with no cut-off", () => {
    expect(describeCutOff(null, now)).toBeNull();
    expect(describeCutOff(undefined, now)).toBeNull();
  });

  it("calls a User Disabled once the moment has passed, with the reason and no Access ends line", () => {
    expect(describeCutOff({ at: "2026-11-30T16:00:00.000Z", reason: "Terminated" }, now)).toEqual({
      state: "disabled",
      reason: "Terminated",
      accessEnds: null,
    });
  });

  it("is Disabled exactly at the moment", () => {
    expect(describeCutOff({ at: now.toISOString(), reason: "AWOL" }, now)?.state).toBe("disabled");
  });

  it("shows 'Access ends' in Manila time while the cut-off is ahead", () => {
    // 15:59 UTC on 31 Dec is 11:59 PM in Manila.
    expect(describeCutOff({ at: "2026-12-31T15:59:00.000Z", reason: "Resigned" }, now)).toEqual({
      state: "scheduled",
      reason: "Resigned",
      accessEnds: "Access ends 31 Dec 2026, 11:59 PM",
    });
  });
});

describe("formatCutOffMoment", () => {
  it("uses Manila time whatever the viewer's zone", () => {
    expect(formatCutOffMoment(new Date("2026-12-31T16:00:00Z"))).toBe("1 Jan 2027, 12:00 AM");
  });
});

describe("toCutOffView", () => {
  it("carries the moment as an ISO instant and drops an unknown reason", () => {
    expect(toCutOffView(new Date("2026-12-31T15:59:00Z"), "Resigned")).toEqual({ at: "2026-12-31T15:59:00.000Z", reason: "Resigned" });
    expect(toCutOffView(new Date(), "Quit")).toBeNull();
    expect(toCutOffView(null, "Resigned")).toBeNull();
  });
});
