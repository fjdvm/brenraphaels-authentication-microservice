import "server-only";

import { prisma } from "@/lib/db/prisma";

import { createAttemptLimiter } from "./attempt-limit";
import { createPgAttemptStore } from "./attempt-store";

const store = createPgAttemptStore({ query: (sql) => prisma.$queryRaw(sql) });

/** The Portal's attempt limit, counted in Postgres so every replica agrees (ticket #372). */
export const attemptLimiter = createAttemptLimiter(store);

/** Deletes counters that can no longer refuse anyone. Run by the daily cron. */
export function deleteExpiredAttemptCounters(now: Date = new Date()): Promise<number> {
  return store.deleteExpired(now);
}
