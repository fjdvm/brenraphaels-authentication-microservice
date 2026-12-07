import { describe, expect, it, vi } from "vitest";

import { liftCutOff, type LiftPorts } from "./lift";

function ports(overrides: Partial<LiftPorts> = {}): LiftPorts {
  return {
    findActor: vi.fn(async () => ({ isDeleted: false, roleName: "Admin" })),
    findTarget: vi.fn(async () => ({ username: "2026-FM-003", isDeleted: false, hasCutOff: true })),
    clearCutOff: vi.fn(async () => true),
    audit: vi.fn(async () => undefined),
    ...overrides,
  };
}

describe("liftCutOff", () => {
  it("clears the cut-off and logs the Administrator as the actor", async () => {
    const fake = ports();

    expect(await liftCutOff("u-3", "u-1", fake)).toEqual({ ok: true, username: "2026-FM-003" });
    expect(fake.clearCutOff).toHaveBeenCalledWith("u-3");
    expect(fake.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "user.access_cutoff_lifted", outcome: "SUCCESS", actorId: "u-1", targetUserId: "u-3" }),
    );
    expect(fake.audit).toHaveBeenCalledTimes(1);
  });

  it("refuses a CEO on the server, changing and recording nothing but the refusal", async () => {
    const fake = ports({ findActor: vi.fn(async () => ({ isDeleted: false, roleName: "CEO" })) });

    expect(await liftCutOff("u-3", "u-2", fake)).toEqual({ ok: false, error: "You are not allowed to manage Users." });
    expect(fake.clearCutOff).not.toHaveBeenCalled();
    expect(fake.audit).toHaveBeenCalledWith(expect.objectContaining({ outcome: "FAILURE", actorId: "u-2", targetUserId: null }));
  });

  it("refuses a Deleted or unknown actor", async () => {
    const deleted = ports({ findActor: vi.fn(async () => ({ isDeleted: true, roleName: "Admin" })) });
    const unknown = ports({ findActor: vi.fn(async () => null) });

    expect((await liftCutOff("u-3", "u-1", deleted)).ok).toBe(false);
    expect((await liftCutOff("u-3", "ghost", unknown)).ok).toBe(false);
    expect(unknown.audit).toHaveBeenCalledWith(expect.objectContaining({ actorId: null }));
    expect(deleted.clearCutOff).not.toHaveBeenCalled();
    expect(unknown.clearCutOff).not.toHaveBeenCalled();
  });

  it("does not reference a User that does not exist", async () => {
    const fake = ports({ findTarget: vi.fn(async () => null) });

    expect(await liftCutOff("forged", "u-1", fake)).toEqual({ ok: false, error: "That User no longer exists." });
    expect(fake.audit).toHaveBeenCalledWith(expect.objectContaining({ outcome: "FAILURE", targetUserId: null }));
  });

  it("says so when there is no cut-off to lift, or the User is Deleted", async () => {
    const none = ports({ findTarget: vi.fn(async () => ({ username: "2026-FM-003", isDeleted: false, hasCutOff: false })) });
    const gone = ports({ findTarget: vi.fn(async () => ({ username: "2026-FM-003", isDeleted: true, hasCutOff: true })) });
    const raced = ports({ clearCutOff: vi.fn(async () => false) });

    for (const fake of [none, gone, raced]) {
      expect(await liftCutOff("u-3", "u-1", fake)).toEqual({ ok: false, error: "2026-FM-003 has no access cut-off to lift." });
      expect(fake.audit).toHaveBeenCalledWith(expect.objectContaining({ outcome: "FAILURE", targetUserId: "u-3" }));
    }
    expect(none.clearCutOff).not.toHaveBeenCalled();
  });

  it("never puts a password or personal detail in the log", async () => {
    const fake = ports();
    await liftCutOff("u-3", "u-1", fake);

    const detail = JSON.stringify(vi.mocked(fake.audit).mock.calls);
    expect(detail).not.toMatch(/password|@|token/i);
  });
});
