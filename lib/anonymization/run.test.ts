import { describe, expect, it, vi } from "vitest";
import type { AuditEventInput } from "@/lib/audit/events";
import { anonymizeDeletedUsers } from "./run";

const now = new Date("2026-12-10T00:00:00Z");
const ports = (over: Partial<Parameters<typeof anonymizeDeletedUsers>[0]["store"]> = {}) => {
  const audit = vi.fn(async (_event: AuditEventInput) => {});
  const store = { findDueIds: vi.fn(async () => ["a", "b", "c"]), anonymize: vi.fn(async () => true), ...over };
  return { audit, store, ports: { store, audit, now: () => now, days: 365 } };
};

describe("anonymizeDeletedUsers", () => {
  it("looks back one period and anonymizes each due User", async () => {
    const { ports: p, store } = ports();
    expect(await anonymizeDeletedUsers(p)).toEqual({ due: 3, anonymized: 3, failed: 0 });
    expect(store.findDueIds).toHaveBeenCalledWith(new Date("2025-12-10T00:00:00Z"));
  });

  it("counts a User that changed nothing (restored or already done) as not anonymized", async () => {
    const { ports: p } = ports({ anonymize: vi.fn(async (id: string) => id !== "b") });
    expect(await anonymizeDeletedUsers(p)).toEqual({ due: 3, anonymized: 2, failed: 0 });
  });

  it("keeps going when one User fails and reports it", async () => {
    const { ports: p, audit } = ports({ anonymize: vi.fn(async (id: string) => { if (id === "a") throw new Error("boom"); return true; }) });
    expect(await anonymizeDeletedUsers(p)).toEqual({ due: 3, anonymized: 2, failed: 1 });
    expect(audit.mock.calls[0][0]).toMatchObject({ outcome: "FAILURE" });
  });

  it("records one summary event with counts and no personal data", async () => {
    const { ports: p, audit } = ports();
    await anonymizeDeletedUsers(p);
    expect(audit).toHaveBeenCalledTimes(1);
    expect(audit.mock.calls[0][0]).toEqual({
      action: "users.anonymize_run", outcome: "SUCCESS",
      systemActor: { id: "anonymize-deleted-users", name: "Anonymize deleted Users" },
      detail: "Anonymized 3 of 3 due User(s); 0 failed.",
    });
  });

  it("does nothing, and says so, when nobody is due", async () => {
    const { ports: p, store } = ports({ findDueIds: vi.fn(async () => []) });
    expect(await anonymizeDeletedUsers(p)).toEqual({ due: 0, anonymized: 0, failed: 0 });
    expect(store.anonymize).not.toHaveBeenCalled();
  });
});
