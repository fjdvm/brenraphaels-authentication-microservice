import { describe, expect, it, vi } from "vitest";

import { deactivateUser } from "./deactivate";
import { manualPorts as ports } from "./manual.test-support";

const now = { reason: "Suspended", remark: "Pending review of a cash count variance.", cutOffAt: null } as const;
const later = { ...now, reason: "Other", cutOffAt: new Date("2026-12-12T10:00:00Z") } as const;

describe("deactivateUser", () => {
  it("cuts access now and logs the Administrator with the reason and the remark", async () => {
    const fake = ports();

    expect(await deactivateUser("u-3", "u-1", now, fake)).toEqual({ ok: true, username: "2026-FM-003" });
    expect(fake.setCutOff).toHaveBeenCalledWith("u-3", new Date("2026-12-10T02:00:00Z"), new Date("2026-12-10T02:00:00Z"), "Suspended", "Jude Nitram", now.remark);
    expect(fake.startNotice).toHaveBeenCalledTimes(1);
    expect(fake.startNotice).toHaveBeenCalledWith({ id: "notice-1", payload: { state: "deactivated" } });
    expect(fake.audit).toHaveBeenCalledWith({
      action: "user.access_cutoff_requested",
      outcome: "SUCCESS",
      actorId: "u-1",
      targetUserId: "u-3",
      detail: "Deactivated (Suspended): Pending review of a cash count variance.",
    });
  });

  it("schedules a future cut-off and says when access ends", async () => {
    const fake = ports();

    expect((await deactivateUser("u-3", "u-1", later, fake)).ok).toBe(true);
    expect(fake.setCutOff).toHaveBeenCalledWith("u-3", later.cutOffAt, expect.any(Date), "Other", "Jude Nitram", now.remark);
    expect(fake.audit).toHaveBeenCalledWith(expect.objectContaining({ detail: "Scheduled deactivation, access ends 12 Dec 2026, 6:00 PM (Other): Pending review of a cash count variance." }));
  });

  it("replaces an earlier cut-off that has not happened, and the log says so", async () => {
    const fake = ports({ findTarget: vi.fn(async () => ({ username: "2026-FM-003", isDeleted: false, cutOffAt: new Date("2026-12-31T00:00:00Z") })) });

    expect((await deactivateUser("u-3", "u-1", now, fake)).ok).toBe(true);
    expect(fake.audit).toHaveBeenCalledWith(expect.objectContaining({ detail: expect.stringMatching(/^Replaced the earlier cut-off: Deactivated \(Suspended\)/) }));
  });

  it.each([
    ["yourself", "u-1", {}, "You cannot deactivate your own User."],
    ["a Deleted User", "u-3", { findTarget: vi.fn(async () => ({ username: "2026-FM-003", isDeleted: true, cutOffAt: null })) }, "A Deleted User cannot be deactivated. Restore them first."],
    ["someone already deactivated", "u-3", { findTarget: vi.fn(async () => ({ username: "2026-FM-003", isDeleted: false, cutOffAt: new Date("2026-12-09T00:00:00Z") })) }, "2026-FM-003 is already deactivated. Reactivate them first."],
    ["the last working Administrator", "u-3", { setCutOff: vi.fn(async () => null) }, "The last Administrator cannot be deactivated."],
    ["a User that does not exist", "forged", { findTarget: vi.fn(async () => null) }, "That User no longer exists."],
  ])("refuses %s with a clear message and logs the refusal", async (_name, target, overrides, message) => {
    const fake = ports(overrides);

    expect(await deactivateUser(target, "u-1", now, fake)).toEqual({ ok: false, error: message });
    expect(fake.audit).toHaveBeenCalledTimes(1);
    expect(fake.startNotice).not.toHaveBeenCalled();
    expect(fake.audit).toHaveBeenCalledWith(expect.objectContaining({ outcome: "FAILURE", actorId: "u-1" }));
    if (target !== "u-3" || "findTarget" in overrides) expect(fake.setCutOff).not.toHaveBeenCalled();
  });

  it("refuses a CEO and any other role on the server, before touching the User", async () => {
    for (const roleName of ["CEO", "Cashier", "Staff / Employee"]) {
      const fake = ports({ findActor: vi.fn(async () => ({ isDeleted: false, roleName, displayName: "X" })) });

      expect(await deactivateUser("u-3", "u-2", now, fake)).toEqual({ ok: false, error: "You are not allowed to manage Users." });
      expect(fake.findTarget).not.toHaveBeenCalled();
      expect(fake.setCutOff).not.toHaveBeenCalled();
    }
  });
});
