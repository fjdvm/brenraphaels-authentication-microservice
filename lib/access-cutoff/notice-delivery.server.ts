import "server-only";
import { deliverStatus, type StatusDelivery } from "@/lib/account-requests/delivery";
import { prisma } from "@/lib/db/prisma";

const active = new Set<string>();

/**
 * Sends a committed notice to HRMS, retrying with the same backoff as Account request status pushes and removing it once HRMS answers
 * 2xx. Starts directly from the committed event, so a failed outbox read cannot strand it. Nothing polls (ADR-0005). Several replicas may
 * deliver the same notice; its `id` lets HRMS ignore a repeat.
 */
export function startNoticeDelivery(delivery: StatusDelivery) {
  if (active.has(delivery.id)) return;
  active.add(delivery.id);
  void deliverStatus(delivery, {
    async send(payload) {
      const url = process.env.HRMS_ACCESS_NOTICE_WEBHOOK_URL;
      const secret = process.env.HRMS_SYSTEM_SECRET;
      if (!url || !secret) throw new Error("HRMS access notice webhook is not configured");
      return fetch(url, { method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(10_000), redirect: "error" });
    },
    async acknowledge(id) {
      await prisma.accessCutOffNotice.deleteMany({ where: { id } });
      active.delete(id);
    },
    later(run, delay) { setTimeout(() => { void run(); }, delay).unref(); },
  });
}

/** Startup recovery only; fails initialization on a database outage so the host can restart. */
export async function resumePendingNotices() {
  const notices = await prisma.accessCutOffNotice.findMany({ orderBy: { createdAt: "asc" } });
  for (const notice of notices) startNoticeDelivery({ id: notice.id, payload: notice.payload });
}
