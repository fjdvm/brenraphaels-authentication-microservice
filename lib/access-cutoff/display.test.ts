import { describe, expect, it } from "vitest";

import { describeCutOff, formatCutOffDay, formatCutOffMoment, toCutOffView } from "./display";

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
  const stored = { cutOffAt: new Date("2026-12-31T15:59:00Z"), cutOffReason: "Suspended", cutOffRequestedBy: "Jude Nitram", cutOffSetAt: new Date("2026-12-05T01:00:00Z"), cutOffRemark: "Cash variance" };

  it("carries the moment as an ISO instant with who, when and the remark", () => {
    expect(toCutOffView(stored)).toEqual({ at: "2026-12-31T15:59:00.000Z", reason: "Suspended", by: "Jude Nitram", setAt: "2026-12-05T01:00:00.000Z", remark: "Cash variance" });
  });

  it("drops an unknown reason and a missing moment", () => {
    expect(toCutOffView({ ...stored, cutOffReason: "Quit" })).toBeNull();
    expect(toCutOffView({ ...stored, cutOffAt: null })).toBeNull();
  });
});

describe("formatCutOffDay", () => {
  it("names the day in Manila time", () => {
    expect(formatCutOffDay(new Date("2026-12-04T17:00:00Z"))).toBe("Dec 5, 2026");
  });
});
