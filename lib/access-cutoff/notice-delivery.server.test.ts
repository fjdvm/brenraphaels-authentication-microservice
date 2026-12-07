import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { findMany, deleteMany } = vi.hoisted(() => ({
  findMany: vi.fn(async () => [{ id: "pending-1", payload: { state: "reactivated" }, createdAt: new Date() }]),
  deleteMany: vi.fn(async () => ({ count: 1 })),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { accessCutOffNotice: { findMany, deleteMany } } }));
import { resumePendingNotices, startNoticeDelivery } from "./notice-delivery.server";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.clearAllMocks(); });

const configure = () => {
  vi.useFakeTimers();
  vi.stubEnv("HRMS_ACCESS_NOTICE_WEBHOOK_URL", "https://hrms.example.test/notice");
  vi.stubEnv("HRMS_SYSTEM_SECRET", "system-secret");
};

it("retries while HRMS is down and delivers once, then removes the notice", async () => {
  configure();
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockRejectedValueOnce(new Error("connection refused"))
    .mockResolvedValueOnce(new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", fetch);
  const payload = { id: "notice-1", state: "deactivated", reference: null, workEmail: "ada@brenraphaels.ph" };

  startNoticeDelivery({ id: "notice-1", payload });
  await vi.advanceTimersByTimeAsync(0);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(deleteMany).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(1000);
  expect(fetch).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(2000);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(deleteMany).toHaveBeenCalledTimes(1);
  expect(deleteMany).toHaveBeenCalledWith({ where: { id: "notice-1" } });

  // Acknowledged: no further push, however long it waits.
  await vi.advanceTimersByTimeAsync(600_000);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls[2][1].headers.authorization).toBe("Bearer system-secret");
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual(payload);
});

it("does not start the same notice twice while it is in flight", async () => {
  configure();
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", fetch);

  startNoticeDelivery({ id: "notice-dup", payload: {} });
  startNoticeDelivery({ id: "notice-dup", payload: {} });
  await vi.advanceTimersByTimeAsync(0);

  expect(fetch).toHaveBeenCalledTimes(1);
});

it("keeps a notice pending, retrying, while the webhook is not configured", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);

  startNoticeDelivery({ id: "notice-unconfigured", payload: {} });
  await vi.advanceTimersByTimeAsync(5000);

  expect(fetch).not.toHaveBeenCalled();
  expect(deleteMany).not.toHaveBeenCalled();
});

it("resumes what was still pending when the Portal restarted", async () => {
  configure();
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", fetch);

  await resumePendingNotices();
  await vi.advanceTimersByTimeAsync(0);

  expect(findMany).toHaveBeenCalledTimes(1);
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ state: "reactivated" });
  expect(deleteMany).toHaveBeenCalledWith({ where: { id: "pending-1" } });
});
