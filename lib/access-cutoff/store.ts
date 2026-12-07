import { Prisma } from "@prisma/client";
import type { CutOffReason } from "./rule";

type Database = { query<T>(sql: Prisma.Sql): Promise<T[]> };

export type CutOffUser = { id: string; username: string; isDeleted: boolean; cutOffAt: Date | null; isAdministrator: boolean };
export type CutOffStore = {
  findSystemByName(name: string): Promise<{ id: string; backendSecretHash: string | null } | null>;
  /** The User behind an Account request reference first, then the work email (case-insensitive). */
  findUser(systemId: string, reference: string | undefined, workEmail: string): Promise<CutOffUser | null>;
  /**
   * Sets or replaces the cut-off unless the User is Deleted, already disabled, or the last working Administrator. The last-Administrator
   * check is in the same statement, so two concurrent calls cannot cut off both. Returns the stored moment, or null if nothing changed.
   * `remark` is for an Administrator's manual Deactivate only; a call from HRMS leaves it empty and replaces any earlier remark.
   */
  setCutOff(userId: string, moment: Date, now: Date, reason: CutOffReason, requestedBy: string, remark?: string | null): Promise<Date | null>;
  /** Clears the cut-off of a non-Deleted User, which re-enables one it had disabled. Returns whether a cut-off was cleared. */
  clearCutOff(userId: string): Promise<boolean>;
  /** Everyone with an administrative Role who is not Deleted: who gets the bell notice. */
  administratorIds(): Promise<string[]>;
};

const SELECT_USER = Prisma.sql`SELECT u.id, u.username, u."isDeleted", u."cutOffAt", r."isAdministrator" FROM "User" u JOIN "Role" r ON r.id = u."roleId"`;

/** Parameterized SQL is shared by the real Portal database and the in-memory Postgres tests. */
export function createCutOffStore(db: Database): CutOffStore {
  return {
    async findSystemByName(name) {
      const rows = await db.query<{ id: string; backendSecretHash: string | null }>(Prisma.sql`
        SELECT id, "backendSecretHash" FROM "System" WHERE name = ${name}`);
      return rows[0] ?? null;
    },
    async findUser(systemId, reference, workEmail) {
      if (reference) {
        const byReference = await db.query<CutOffUser>(Prisma.sql`${SELECT_USER}
          JOIN "AccountRequest" a ON a."createdUserId" = u.id
          WHERE a."sourceSystemId" = ${systemId} AND a.reference = ${reference}`);
        if (byReference[0]) return byReference[0];
      }
      const byEmail = await db.query<CutOffUser>(Prisma.sql`${SELECT_USER} WHERE lower(u.email) = lower(${workEmail})`);
      return byEmail[0] ?? null;
    },
    async setCutOff(userId, moment, now, reason, requestedBy, remark = null) {
      const rows = await db.query<{ cutOffAt: Date }>(Prisma.sql`
        UPDATE "User" u SET "cutOffAt" = ${moment}, "cutOffReason" = ${reason}, "cutOffRequestedBy" = ${requestedBy},
          "cutOffRemark" = ${remark}, "cutOffSetAt" = ${now}
        WHERE u.id = ${userId} AND NOT u."isDeleted" AND (u."cutOffAt" IS NULL OR u."cutOffAt" > ${now})
          AND (NOT (SELECT "isAdministrator" FROM "Role" WHERE id = u."roleId") OR EXISTS (
            SELECT 1 FROM "User" o JOIN "Role" ro ON ro.id = o."roleId"
            WHERE o.id <> u.id AND ro."isAdministrator" AND NOT o."isDeleted" AND (o."cutOffAt" IS NULL OR o."cutOffAt" > ${now})))
        RETURNING "cutOffAt"`);
      return rows[0]?.cutOffAt ?? null;
    },
    async clearCutOff(userId) {
      const rows = await db.query<{ id: string }>(Prisma.sql`
        UPDATE "User" SET "cutOffAt" = NULL, "cutOffReason" = NULL, "cutOffRequestedBy" = NULL, "cutOffRemark" = NULL, "cutOffSetAt" = NULL
        WHERE id = ${userId} AND NOT "isDeleted" AND "cutOffAt" IS NOT NULL RETURNING id`);
      return rows.length === 1;
    },
    async administratorIds() {
      const users = await db.query<{ id: string }>(Prisma.sql`
        SELECT u.id FROM "User" u JOIN "Role" r ON r.id = u."roleId" WHERE NOT u."isDeleted" AND r."isAdministrator" ORDER BY u.id`);
      return users.map(user => user.id);
    },
  };
}
