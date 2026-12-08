import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const run = vi.fn();
vi.mock("@/lib/anonymization/live.server", () => ({ runAnonymization: () => run() }));
const cleanup = vi.fn();
vi.mock("@/lib/auth/attempt-limit.server", () => ({ deleteExpiredAttemptCounters: () => cleanup() }));

import { GET } from "./route";

const call = (authorization?: string) => GET(new Request("https://portal.test/api/cron/anonymize-deleted-users", { headers: authorization ? { authorization } : {} }));

beforeEach(() => { process.env.CRON_SECRET = "s3cret-value"; run.mockReset(); cleanup.mockReset(); cleanup.mockResolvedValue(3); });
afterEach(() => { delete process.env.CRON_SECRET; });

describe("anonymize-deleted-users cron route", () => {
  it("refuses a missing, wrong or unset secret and runs nothing", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer nope")).status).toBe(401);
    delete process.env.CRON_SECRET;
    expect((await call("Bearer undefined")).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it("returns the counts on success", async () => {
    run.mockResolvedValue({ due: 2, anonymized: 2, failed: 0 });
    const res = await call("Bearer s3cret-value");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ due: 2, anonymized: 2, failed: 0, attemptCountersDeleted: 3 });
  });

  it("deletes expired attempt counters, and a failed cleanup does not turn the run red", async () => {
    run.mockResolvedValue({ due: 0, anonymized: 0, failed: 0 });
    cleanup.mockRejectedValue(new Error("db blip"));
    const res = await call("Bearer s3cret-value");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ due: 0, anonymized: 0, failed: 0 });
  });

  it("answers 500 when some Users failed so the schedule shows red", async () => {
    run.mockResolvedValue({ due: 2, anonymized: 1, failed: 1 });
    expect((await call("Bearer s3cret-value")).status).toBe(500);
  });

  it("answers 503 when the job cannot run", async () => {
    run.mockRejectedValue(new Error("db down"));
    expect((await call("Bearer s3cret-value")).status).toBe(503);
  });
});
