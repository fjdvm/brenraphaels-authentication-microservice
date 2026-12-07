import "server-only";
import { recordAuditEvent } from "@/lib/audit/audit-logs.server";
import { prisma } from "@/lib/db/prisma";
import type { LiftPorts } from "./lift";
import { createCutOffStore } from "./store";

const store = createCutOffStore({ query: sql => prisma.$queryRaw(sql) });

export function createProductionLiftPorts(): LiftPorts {
  return {
    async findActor(id) {
      const user = await prisma.user.findUnique({ where: { id }, select: { isDeleted: true, role: { select: { name: true } } } });
      return user && { isDeleted: user.isDeleted, roleName: user.role.name };
    },
    async findTarget(id) {
      const user = await prisma.user.findUnique({ where: { id }, select: { username: true, isDeleted: true, cutOffAt: true } });
      return user && { username: user.username, isDeleted: user.isDeleted, hasCutOff: user.cutOffAt !== null };
    },
    clearCutOff: store.clearCutOff,
    audit: recordAuditEvent,
  };
}
