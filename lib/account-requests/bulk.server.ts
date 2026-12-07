import "server-only";
import { prisma } from "@/lib/db/prisma";
import { recordAuditEvent } from "@/lib/audit/audit-logs.server";
import { bulkCreateRequests } from "./bulk";
import { fulfillAccountRequest } from "./fulfillment.server";

/** Bulk create for an Administrator: the single Create account operation for each request, then one log entry. */
export function bulkCreateAccountRequests(ids: string[], administrator: { id: string }) {
  return bulkCreateRequests(ids, {
    findRequests: (wanted) => prisma.accountRequest.findMany({
      where: { id: { in: wanted } },
      select: { id: true, reference: true, personName: true, workEmail: true, roleId: true, moduleIds: true, status: true, createdAt: true },
    }),
    createOne: (id, input) => fulfillAccountRequest(id, input, administrator),
    audit: (detail) => recordAuditEvent({ action: "account_request.bulk_create", outcome: "SUCCESS", actorId: administrator.id, detail }),
  });
}
