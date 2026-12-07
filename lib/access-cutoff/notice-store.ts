import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { StatusDelivery } from "@/lib/account-requests/delivery";
import type { CutOffReason } from "./rule";
import { clearCutOffStatement, setCutOffStatement } from "./statements";

type Database = { query<T>(sql: Prisma.Sql): Promise<T[]> };

/** What HRMS is told. `deactivated` is cut off now, `scheduled` is a future moment, `reactivated` clears it. Never the remark. */
export type AccessNoticeState = "deactivated" | "scheduled" | "reactivated";

/** The User as HRMS knows them: the Account request reference when there is one, else the work email, which is always sent. */
const reference = Prisma.sql`(SELECT a.reference FROM "AccountRequest" a JOIN "System" s ON s.id = a."sourceSystemId"
  WHERE a."createdUserId" = changed.id AND s.name = 'HRMS' ORDER BY a."createdAt" DESC LIMIT 1)`;

function noticeInsert(state: AccessNoticeState, moment: Date | null, reason: CutOffReason | null, actor: string, now: Date) {
  const id = randomUUID();
  const insert = Prisma.sql`
    INSERT INTO "AccessCutOffNotice" (id, "userId", payload)
    SELECT ${id}, changed.id, jsonb_build_object(
      'id', ${id}::text, 'reference', ${reference}, 'workEmail', changed.email, 'state', ${state}::text,
      'cutOffAt', ${moment?.toISOString() ?? null}::text, 'reason', ${reason}::text, 'actor', ${actor}::text, 'occurredAt', ${now.toISOString()}::text)
    FROM changed RETURNING id, payload`;
  return insert;
}

export type NoticeStore = {
  /** Sets the cut-off and saves its notice in the same statement. Null when nothing changed (Deleted, already disabled, last Administrator). */
  setCutOffWithNotice(userId: string, moment: Date, now: Date, reason: CutOffReason, actor: string, remark: string): Promise<{ moment: Date; delivery: StatusDelivery } | null>;
  /** Clears the cut-off and saves its notice in the same statement. Null when there was nothing to clear. */
  clearCutOffWithNotice(userId: string, now: Date, actor: string): Promise<StatusDelivery | null>;
};

/** One statement commits the change and its durable notice, so a crash can never leave one without the other. */
export function createNoticeStore(db: Database): NoticeStore {
  return {
    async setCutOffWithNotice(userId, moment, now, reason, actor, remark) {
      const state: AccessNoticeState = moment.getTime() > now.getTime() ? "scheduled" : "deactivated";
      const rows = await db.query<{ id: string; payload: unknown; cutOffAt: Date }>(Prisma.sql`
        WITH changed AS (${setCutOffStatement(userId, moment, now, reason, actor, remark)}), notice AS (${noticeInsert(state, moment, reason, actor, now)})
        SELECT notice.id, notice.payload, changed."cutOffAt" FROM notice CROSS JOIN changed`);
      return rows[0] ? { moment: rows[0].cutOffAt, delivery: { id: rows[0].id, payload: rows[0].payload } } : null;
    },
    async clearCutOffWithNotice(userId, now, actor) {
      const rows = await db.query<{ id: string; payload: unknown }>(Prisma.sql`
        WITH changed AS (${clearCutOffStatement(userId)}), notice AS (${noticeInsert("reactivated", null, null, actor, now)})
        SELECT id, payload FROM notice`);
      return rows[0] ? { id: rows[0].id, payload: rows[0].payload } : null;
    },
  };
}
