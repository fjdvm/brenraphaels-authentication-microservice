import { Prisma } from "@prisma/client";
import { placeholderFor, RUN_LIMIT } from "./rule";

type Database = { query<T>(sql: Prisma.Sql): Promise<T[]> };

export type AnonymizeStore = {
  /** Ids of Users Deleted at or before `cutoff` and not yet anonymized, oldest first. */
  findDueIds(cutoff: Date): Promise<string[]>;
  /** Anonymizes one User if it is still due. Returns false when nothing changed (restored, or already done). */
  anonymize(id: string, cutoff: Date, now: Date): Promise<boolean>;
};

/**
 * One statement per User, so the Portal row, the Neon Auth identity, its sessions, its password and its
 * pending HRMS notices change together or not at all. The WHERE re-checks the User is still Deleted and
 * due, so a User restored a moment ago is left alone and a repeat changes nothing.
 */
export function createAnonymizeStore(db: Database): AnonymizeStore {
  return {
    findDueIds: async (cutoff) =>
      (await db.query<{ id: string }>(Prisma.sql`
        SELECT id FROM "User"
        WHERE "isDeleted" AND "anonymizedAt" IS NULL AND "deletedAt" <= ${cutoff}
        ORDER BY "deletedAt", id LIMIT ${RUN_LIMIT}`)).map(row => row.id),

    async anonymize(id, cutoff, now) {
      const p = placeholderFor(id);
      const rows = await db.query<{ id: string }>(Prisma.sql`
        WITH due AS (
          SELECT id, "neonAuthUserId" FROM "User"
          WHERE id = ${id} AND "isDeleted" AND "anonymizedAt" IS NULL AND "deletedAt" <= ${cutoff}
          FOR UPDATE
        ),
        changed AS (
          UPDATE "User" u SET "firstName" = ${p.firstName}, "lastName" = ${p.lastName}, username = ${p.username}, email = ${p.email},
            "cutOffRemark" = NULL, "cutOffRequestedBy" = NULL, "anonymizedAt" = ${now}
          FROM due WHERE u.id = due.id RETURNING u.id
        ),
        notices AS (DELETE FROM "AccessCutOffNotice" WHERE "userId" IN (SELECT id FROM changed)),
        tokens AS (
          DELETE FROM neon_auth.verification
          WHERE lower(identifier) IN (SELECT lower(email) FROM neon_auth."user" WHERE id::text IN (SELECT "neonAuthUserId" FROM due))
        ),
        sessions AS (DELETE FROM neon_auth.session WHERE "userId"::text IN (SELECT "neonAuthUserId" FROM due)),
        accounts AS (DELETE FROM neon_auth.account WHERE "userId"::text IN (SELECT "neonAuthUserId" FROM due)),
        identity AS (
          UPDATE neon_auth."user" SET name = ${`${p.firstName} ${p.lastName}`}, email = ${p.email}, image = NULL, "updatedAt" = ${now}
          WHERE id::text IN (SELECT "neonAuthUserId" FROM due)
        )
        SELECT id FROM changed`);
      return rows.length > 0;
    },
  };
}
