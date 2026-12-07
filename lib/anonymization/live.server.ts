import "server-only";
import { recordAuditEvent } from "@/lib/audit/audit-logs.server";
import { prisma } from "@/lib/db/prisma";
import { anonymizeDeletedUsers, type AnonymizeResult } from "./run";
import { anonymizeAfterDays } from "./rule";
import { createAnonymizeStore } from "./store";

const store = createAnonymizeStore({ query: sql => prisma.$queryRaw(sql) });

export function runAnonymization(): Promise<AnonymizeResult> {
  return anonymizeDeletedUsers({
    store,
    audit: recordAuditEvent,
    now: () => new Date(),
    days: anonymizeAfterDays(process.env.USER_ANONYMIZE_AFTER_DAYS),
  });
}
