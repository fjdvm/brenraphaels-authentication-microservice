import "server-only";
import { recordAuditEvent } from "@/lib/audit/audit-logs.server";
import { prisma } from "@/lib/db/prisma";
import type { ManualPorts } from "./manual";
import { createCutOffStore } from "./store";

const store = createCutOffStore({ query: sql => prisma.$queryRaw(sql) });

export function createProductionManualPorts(): ManualPorts {
  return {
    async findActor(id) {
      const user = await prisma.user.findUnique({ where: { id }, select: { isDeleted: true, firstName: true, lastName: true, role: { select: { name: true } } } });
      return user && { isDeleted: user.isDeleted, roleName: user.role.name, displayName: `${user.firstName} ${user.lastName}` };
    },
    findTarget(id) {
      return prisma.user.findUnique({ where: { id }, select: { username: true, isDeleted: true, cutOffAt: true } });
    },
    setCutOff: (userId, moment, now, reason, requestedBy, remark) => store.setCutOff(userId, moment, now, reason, requestedBy, remark),
    clearCutOff: store.clearCutOff,
    audit: recordAuditEvent,
    now: () => new Date(),
  };
}
