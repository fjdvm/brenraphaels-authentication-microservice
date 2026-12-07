import { Prisma } from "@prisma/client";

import type { AttemptStore, Counter } from "./attempt-limit";

type Database = { query<T>(sql: Prisma.Sql): Promise<T[]> };

/** The longest window any rule uses; a row older than this can no longer refuse anyone. */
export const LONGEST_WINDOW_SECONDS = 3600;

/** Attempt counters in Postgres. Each increment is one atomic statement, so replicas agree. */
export function createPgAttemptStore(db: Database): AttemptStore & { deleteExpired(now: Date): Promise<number> } {
  return {
    async read(keys) {
      if (keys.length === 0) return new Map();
      const rows = await db.query<{ key: string } & Counter>(Prisma.sql`
        SELECT "key", "count", "windowStartedAt" FROM "AuthAttemptCounter" WHERE "key" IN (${Prisma.join(keys)})`);
      return new Map(rows.map(({ key, count, windowStartedAt }) => [key, { count, windowStartedAt: new Date(windowStartedAt) }]));
    },

    async increment(key, windowSeconds, now) {
      const windowFloor = new Date(now.getTime() - windowSeconds * 1000);
      const [row] = await db.query<Counter>(Prisma.sql`
        INSERT INTO "AuthAttemptCounter" ("key", "count", "windowStartedAt")
        VALUES (${key}, 1, ${now})
        ON CONFLICT ("key") DO UPDATE SET
          "count" = CASE WHEN "AuthAttemptCounter"."windowStartedAt" <= ${windowFloor}
            THEN 1 ELSE "AuthAttemptCounter"."count" + 1 END,
          "windowStartedAt" = CASE WHEN "AuthAttemptCounter"."windowStartedAt" <= ${windowFloor}
            THEN ${now} ELSE "AuthAttemptCounter"."windowStartedAt" END
        RETURNING "count", "windowStartedAt"`);
      return { count: row.count, windowStartedAt: new Date(row.windowStartedAt) };
    },

    async decrement(key) {
      await db.query(Prisma.sql`
        UPDATE "AuthAttemptCounter" SET "count" = GREATEST("count" - 1, 0) WHERE "key" = ${key} RETURNING "key"`);
    },

    async remove(key) {
      await db.query(Prisma.sql`DELETE FROM "AuthAttemptCounter" WHERE "key" = ${key} RETURNING "key"`);
    },

    async deleteExpired(now) {
      const floor = new Date(now.getTime() - LONGEST_WINDOW_SECONDS * 1000);
      const rows = await db.query(Prisma.sql`
        DELETE FROM "AuthAttemptCounter" WHERE "windowStartedAt" <= ${floor} RETURNING "key"`);
      return rows.length;
    },
  };
}
