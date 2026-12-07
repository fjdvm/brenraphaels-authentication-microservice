import "server-only";
import { prisma } from "@/lib/db/prisma";
import { recordAuditEvent } from "@/lib/audit/audit-logs.server";
import { bulkDeclineRequests } from "./bulk-decline";
import { declineRequest } from "./decline.server";

/** Bulk decline for an Administrator: the single Decline operation for each request, then one log entry. */
export function bulkDeclineAccountRequests(ids: string[], input: unknown, administrator: { id: string }) {
  return bulkDeclineRequests(ids, input, {
    findRequests: (wanted) => prisma.accountRequest.findMany({ where: { id: { in: wanted } }, select: { id: true, reference: true, personName: true, status: true, createdAt: true } }),
    declineOne: (id, reason) => declineRequest(id, reason, administrator),
    audit: (detail) => recordAuditEvent({ action: "account_request.bulk_decline", outcome: "SUCCESS", actorId: administrator.id, detail }),
  });
}
