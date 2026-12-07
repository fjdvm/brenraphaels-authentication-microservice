import { describe, expect, it, vi } from "vitest";

import { manualPorts as ports } from "./manual.test-support";
import { reactivateUser } from "./reactivate";

const withCutOff = { username: "2026-FM-003", isDeleted: false, cutOffAt: new Date("2026-12-09T00:00:00Z") };

describe("reactivateUser", () => {
  it("clears the cut-off and logs the Administrator as the actor", async () => {
    const fake = ports({ findTarget: vi.fn(async () => withCutOff) });

    expect(await reactivateUser("u-3", "u-1", fake)).toEqual({ ok: true, username: "2026-FM-003" });
    expect(fake.clearCutOff).toHaveBeenCalledWith("u-3", new Date("2026-12-10T02:00:00Z"), "Jude Nitram");
    expect(fake.startNotice).toHaveBeenCalledWith({ id: "notice-2", payload: { state: "reactivated" } });
    expect(fake.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "user.access_cutoff_withdrawn", outcome: "SUCCESS", actorId: "u-1", targetUserId: "u-3" }),
    );
    expect(fake.audit).toHaveBeenCalledTimes(1);
  });

  it("also cancels a cut-off that has not happened yet", async () => {
    const fake = ports({ findTarget: vi.fn(async () => ({ ...withCutOff, cutOffAt: new Date("2027-01-01T00:00:00Z") })) });

    expect((await reactivateUser("u-3", "u-1", fake)).ok).toBe(true);
    expect(fake.clearCutOff).toHaveBeenCalledWith("u-3", expect.any(Date), "Jude Nitram");
    expect(fake.startNotice).toHaveBeenCalledTimes(1);
  });

  it("refuses a CEO on the server, changing nothing", async () => {
    const fake = ports({ findActor: vi.fn(async () => ({ isDeleted: false, roleName: "CEO", displayName: "Cara Eo" })) });

    expect(await reactivateUser("u-3", "u-2", fake)).toEqual({ ok: false, error: "You are not allowed to manage Users." });
    expect(fake.clearCutOff).not.toHaveBeenCalled();
    expect(fake.startNotice).not.toHaveBeenCalled();
    expect(fake.audit).toHaveBeenCalledWith(expect.objectContaining({ outcome: "FAILURE", actorId: "u-2", targetUserId: null }));
  });

  it("refuses any other role, and a Deleted or unknown actor", async () => {
    for (const actor of [{ isDeleted: false, roleName: "Cashier", displayName: "X" }, { isDeleted: true, roleName: "Admin", displayName: "X" }, null]) {
      const fake = ports({ findActor: vi.fn(async () => actor) });
      expect((await reactivateUser("u-3", "u-1", fake)).ok).toBe(false);
      expect(fake.clearCutOff).not.toHaveBeenCalled();
    }
    const unknown = ports({ findActor: vi.fn(async () => null) });
    await reactivateUser("u-3", "ghost", unknown);
    expect(unknown.audit).toHaveBeenCalledWith(expect.objectContaining({ actorId: null }));
  });

  it("does not reference a User that does not exist", async () => {
    const fake = ports({ findTarget: vi.fn(async () => null) });

    expect(await reactivateUser("forged", "u-1", fake)).toEqual({ ok: false, error: "That User no longer exists." });
    expect(fake.audit).toHaveBeenCalledWith(expect.objectContaining({ outcome: "FAILURE", targetUserId: null }));
  });

  it("says so when there is nothing to reactivate, or the User is Deleted", async () => {
    const none = ports();
    const gone = ports({ findTarget: vi.fn(async () => ({ ...withCutOff, isDeleted: true })) });
    const raced = ports({ findTarget: vi.fn(async () => withCutOff), clearCutOff: vi.fn(async () => null) });

    for (const fake of [none, gone, raced]) {
      expect(await reactivateUser("u-3", "u-1", fake)).toEqual({ ok: false, error: "2026-FM-003 is not deactivated." });
      expect(fake.audit).toHaveBeenCalledWith(expect.objectContaining({ outcome: "FAILURE", targetUserId: "u-3" }));
    }
    expect(none.clearCutOff).not.toHaveBeenCalled();
    for (const fake of [none, gone, raced]) expect(fake.startNotice).not.toHaveBeenCalled();
  });
});
