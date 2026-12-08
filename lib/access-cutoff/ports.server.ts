import "server-only";
import { recordAuditEvent } from "@/lib/audit/audit-logs.server";
import { prisma } from "@/lib/db/prisma";
import { notify } from "@/lib/notifications/notifications.server";
import type { CutOffPorts } from "./endpoint";
import { createCutOffStore } from "./store";

export const cutOffPorts: CutOffPorts = {
  ...createCutOffStore({ query: sql => prisma.$queryRaw(sql) }),
  audit: recordAuditEvent,
  notify,
  now: () => new Date(),
};
