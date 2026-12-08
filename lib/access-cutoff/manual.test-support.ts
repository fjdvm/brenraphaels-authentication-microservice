import { vi } from "vitest";

import type { ManualPorts } from "./manual";

/** Fake ports for the manual Deactivate and Reactivate rules: an Administrator acting on a Staff member with no cut-off. */
export function manualPorts(overrides: Partial<ManualPorts> = {}): ManualPorts {
  return {
    findActor: vi.fn(async () => ({ isDeleted: false, roleName: "Admin", displayName: "Jude Nitram" })),
    findTarget: vi.fn(async () => ({ username: "2026-FM-003", isDeleted: false, cutOffAt: null })),
    setCutOff: vi.fn(async (_id, moment) => ({ moment, delivery: { id: "notice-1", payload: { state: "deactivated" } } })),
    clearCutOff: vi.fn(async () => ({ id: "notice-2", payload: { state: "reactivated" } })),
    startNotice: vi.fn(),
    audit: vi.fn(async () => undefined),
    now: () => new Date("2026-12-10T02:00:00Z"),
    ...overrides,
  };
}
