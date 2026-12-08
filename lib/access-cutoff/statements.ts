import { Prisma } from "@prisma/client";
import type { CutOffReason } from "./rule";

/**
 * The SQL that sets a cut-off, shared by HRMS's endpoint and the manual Deactivate so the last-Administrator guard lives once. Unless
 * the User is Deleted, already disabled, or the last working Administrator, it sets the cut-off and returns `id`, `email` and the
 * stored moment. The guard is in this one statement, so two concurrent calls cannot cut off both.
 */
export function setCutOffStatement(userId: string, moment: Date, now: Date, reason: CutOffReason, requestedBy: string, remark: string | null): Prisma.Sql {
  return Prisma.sql`
    UPDATE "User" u SET "cutOffAt" = ${moment}, "cutOffReason" = ${reason}, "cutOffRequestedBy" = ${requestedBy},
      "cutOffRemark" = ${remark}, "cutOffSetAt" = ${now}
    WHERE u.id = ${userId} AND NOT u."isDeleted" AND (u."cutOffAt" IS NULL OR u."cutOffAt" > ${now})
      AND (NOT (SELECT "isAdministrator" FROM "Role" WHERE id = u."roleId") OR EXISTS (
        SELECT 1 FROM "User" o JOIN "Role" ro ON ro.id = o."roleId"
        WHERE o.id <> u.id AND ro."isAdministrator" AND NOT o."isDeleted" AND (o."cutOffAt" IS NULL OR o."cutOffAt" > ${now})))
    RETURNING u.id, u.email, u."cutOffAt"`;
}

/** Clears the cut-off of a non-Deleted User who has one, passed or not, and returns `id` and `email`. */
export function clearCutOffStatement(userId: string): Prisma.Sql {
  return Prisma.sql`
    UPDATE "User" SET "cutOffAt" = NULL, "cutOffReason" = NULL, "cutOffRequestedBy" = NULL, "cutOffRemark" = NULL, "cutOffSetAt" = NULL
    WHERE id = ${userId} AND NOT "isDeleted" AND "cutOffAt" IS NOT NULL RETURNING id, email`;
}
