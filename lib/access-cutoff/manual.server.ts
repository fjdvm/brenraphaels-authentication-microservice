import "server-only";
import { recordAuditEvent } from "@/lib/audit/audit-logs.server";
import { prisma } from "@/lib/db/prisma";
import type { ManualPorts } from "./manual";
import { startNoticeDelivery } from "./notice-delivery.server";
import { createNoticeStore } from "./notice-store";

const store = createNoticeStore({ query: sql => prisma.$queryRaw(sql) });

export function createProductionManualPorts(): ManualPorts {
  return {
    async findActor(id) {
      const user = await prisma.user.findUnique({ where: { id }, select: { isDeleted: true, firstName: true, lastName: true, role: { select: { name: true } } } });
      return user && { isDeleted: user.isDeleted, roleName: user.role.name, displayName: `${user.firstName} ${user.lastName}` };
    },
    findTarget(id) {
      return prisma.user.findUnique({ where: { id }, select: { username: true, isDeleted: true, cutOffAt: true } });
    },
    setCutOff: store.setCutOffWithNotice,
    clearCutOff: store.clearCutOffWithNotice,
    startNotice: startNoticeDelivery,
    audit: recordAuditEvent,
    now: () => new Date(),
  };
}
