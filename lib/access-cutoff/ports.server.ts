import "server-only";
import { recordAuditEvent } from "@/lib/audit/audit-logs.server";
import { prisma } from "@/lib/db/prisma";
import type { CutOffPorts } from "./endpoint";
import { createCutOffStore } from "./store";

export const cutOffPorts: CutOffPorts = {
  ...createCutOffStore({ query: sql => prisma.$queryRaw(sql) }),
  audit: recordAuditEvent,
  now: () => new Date(),
};
