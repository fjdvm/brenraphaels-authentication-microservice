import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Prisma } from "@prisma/client";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { AuditEventInput } from "@/lib/audit/events";
import { parseDeactivation } from "@/lib/validations/cutoff";
import { deactivateUser } from "./deactivate";
import type { ManualPorts } from "./manual";
import { reactivateUser } from "./reactivate";
import { isRefused } from "./rule";
import { createNoticeStore } from "./notice-store";
import { createCutOffStore } from "./store";

const db = new PGlite();
const audits: AuditEventInput[] = [];
let clock = new Date("2026-12-10T02:00:00Z");
const query = async <T>(sql: Prisma.Sql): Promise<T[]> => (await db.query<T>(sql.text, [...sql.values])).rows;
const store = createNoticeStore({ query });
const notices: unknown[] = [];
const names: Record<string, { roleName: string; displayName: string }> = {
  root: { roleName: "Admin", displayName: "Root Admin" },
  root2: { roleName: "Admin", displayName: "Second Admin" },
  ceo: { roleName: "CEO", displayName: "Cara Eo" },
};
const ports: ManualPorts = {
  async findActor(id) { return names[id] ? { isDeleted: false, ...names[id] } : null; },
  async findTarget(id) {
    const rows = await db.query<{ username: string; isDeleted: boolean; cutOffAt: Date | null }>(`SELECT username, "isDeleted", "cutOffAt" FROM "User" WHERE id = $1`, [id]);
    return rows.rows[0] ?? null;
  },
  setCutOff: store.setCutOffWithNotice,
  clearCutOff: store.clearCutOffWithNotice,
  startNotice: (delivery) => { notices.push(delivery.payload); },
  audit: async (event) => { audits.push(event); },
  now: () => clock,
};
const input = (when: string, over: Record<string, unknown> = {}) => {
  const checked = parseDeactivation({ reason: "Suspended", remark: "Pending review of a cash count variance.", when, ...over }, clock);
  if (!checked.ok) throw new Error(checked.error);
  return checked.value;
};
const user = async (id: string) => (await db.query<Record<string, unknown>>(
  `SELECT username, email, "mustChangePassword", "isDeleted", "cutOffAt", "cutOffReason", "cutOffRequestedBy", "cutOffRemark", "cutOffSetAt" FROM "User" WHERE id = $1`, [id])).rows[0];
const refused = async (id: string) => {
  const row = await user(id);
  return isRefused({ isDeleted: row.isDeleted as boolean, cutOffAt: row.cutOffAt as Date | null }, clock);
};

beforeAll(async () => {
  for (const migration of ["20261003000000_init", "20261005000000_administrator_role_authority", "20261007000000_system_handoff", "20261112000000_module_retirement", "20261114000000_account_requests", "20261115000000_account_request_fulfillment", "20261116000000_account_request_decline", "20261206000000_user_access_cutoff", "20261208000000_user_manual_deactivation", "20261209000000_access_cutoff_notice"]) {
    await db.exec(readFileSync(`prisma/migrations/${migration}/migration.sql`, "utf8"));
  }
  await db.exec(`
    INSERT INTO "Role" (id,name,"isAdministrator") VALUES ('staff','Staff',false),('admin','Admin',true);
    INSERT INTO "User" (id,username,email,"firstName","lastName","roleId","neonAuthUserId","mustChangePassword","isDeleted") VALUES
      ('ada','2026-AS-001','ada@brenraphaels.ph','Ada','Santos','staff','auth-ada',false,false),
      ('ben','2026-BR-002','ben@brenraphaels.ph','Ben','Reyes','staff','auth-ben',false,false),
      ('gone','2026-GD-003','gone@brenraphaels.ph','Gone','Deleted','staff','auth-gone',false,true),
      ('root','2026-ADMIN-001','root@brenraphaels.ph','Root','Admin','admin','auth-root',false,false),
      ('root2','2026-AB-004','root2@brenraphaels.ph','Second','Admin','admin','auth-root2',false,false),
      ('ceo','2026-CE-005','ceo@brenraphaels.ph','Cara','Eo','admin','auth-ceo',false,false);
  `);
}, 30000);
afterAll(async () => { await db.close(); });

it("deactivates now: refused from that moment and not before, identity untouched, remark and actor stored", async () => {
  const before = await user("ada");
  expect(await refused("ada")).toBe(false);

  expect(await deactivateUser("ada", "root", input("now"), ports)).toEqual({ ok: true, username: "2026-AS-001" });

  const after = await user("ada");
  expect(after).toMatchObject({ cutOffReason: "Suspended", cutOffRequestedBy: "Root Admin", cutOffRemark: "Pending review of a cash count variance.", username: before.username, email: before.email, mustChangePassword: false });
  expect((after.cutOffSetAt as Date).toISOString()).toBe(clock.toISOString());
  expect(await refused("ada")).toBe(true);
  expect(audits.at(-1)).toMatchObject({ action: "user.access_cutoff_requested", outcome: "SUCCESS", actorId: "root", targetUserId: "ada", detail: "Deactivated (Suspended): Pending review of a cash count variance." });
});

it("reactivates a passed cut-off with the same password state, clearing every cut-off column", async () => {
  expect(await reactivateUser("ada", "root", ports)).toEqual({ ok: true, username: "2026-AS-001" });

  expect(await user("ada")).toMatchObject({ cutOffAt: null, cutOffReason: null, cutOffRequestedBy: null, cutOffRemark: null, cutOffSetAt: null, mustChangePassword: false });
  expect(await refused("ada")).toBe(false);
  expect(audits.at(-1)).toMatchObject({ action: "user.access_cutoff_withdrawn", actorId: "root", targetUserId: "ada" });
  expect(await reactivateUser("ada", "root", ports)).toEqual({ ok: false, error: "2026-AS-001 is not deactivated." });
});

it("deactivates later: access holds until the moment, then stops, and the reason is the Administrator's", async () => {
  const at = "2026-12-12T18:00"; // 10:00 UTC
  expect((await deactivateUser("ben", "root", input(at, { reason: "Other" }), ports)).ok).toBe(true);

  expect(await refused("ben")).toBe(false);
  clock = new Date("2026-12-12T09:59:59Z");
  expect(await refused("ben")).toBe(false);
  clock = new Date("2026-12-12T10:00:00Z");
  expect(await refused("ben")).toBe(true);
  expect(audits.at(-1)?.detail).toMatch(/^Scheduled deactivation, access ends 12 Dec 2026, 6:00 PM \(Other\)/);
  clock = new Date("2026-12-10T02:00:00Z");
});

it("replaces a scheduled cut-off, including one HRMS set, and the new reason wins", async () => {
  await db.query(`UPDATE "User" SET "cutOffAt" = '2026-12-31T15:59:00Z', "cutOffReason" = 'Resigned', "cutOffRequestedBy" = 'HR Manager', "cutOffRemark" = NULL WHERE id = 'ben'`);

  expect((await deactivateUser("ben", "root", input("now"), ports)).ok).toBe(true);

  expect(await user("ben")).toMatchObject({ cutOffReason: "Suspended", cutOffRequestedBy: "Root Admin" });
  expect(await refused("ben")).toBe(true);
  expect(audits.at(-1)?.detail).toMatch(/^Replaced the earlier cut-off: Deactivated/);
});

it("reactivating cancels a cut-off that has not happened yet, and works on one HRMS set", async () => {
  await reactivateUser("ben", "root", ports);
  await db.query(`UPDATE "User" SET "cutOffAt" = '2026-12-31T15:59:00Z', "cutOffReason" = 'Terminated', "cutOffRequestedBy" = 'HR Manager' WHERE id = 'ben'`);
  expect(await refused("ben")).toBe(false);

  expect((await reactivateUser("ben", "root", ports)).ok).toBe(true);
  expect(await user("ben")).toMatchObject({ cutOffAt: null, cutOffReason: null });
});

it("refuses yourself, a Deleted User and someone already deactivated, changing nothing", async () => {
  await deactivateUser("ben", "root", input("now"), ports);
  const snapshot = JSON.stringify([await user("root"), await user("gone"), await user("ben")]);

  expect(await deactivateUser("root", "root", input("now"), ports)).toEqual({ ok: false, error: "You cannot deactivate your own User." });
  expect(await deactivateUser("gone", "root", input("now"), ports)).toEqual({ ok: false, error: "A Deleted User cannot be deactivated. Restore them first." });
  expect(await deactivateUser("ben", "root", input("now"), ports)).toEqual({ ok: false, error: "2026-BR-002 is already deactivated. Reactivate them first." });

  expect(JSON.stringify([await user("root"), await user("gone"), await user("ben")])).toBe(snapshot);
  await reactivateUser("ben", "root", ports);
});

it("never deactivates the last working Administrator, but can deactivate one of two", async () => {
  await db.query(`UPDATE "User" SET "isDeleted" = true WHERE id = 'ceo'`);
  expect((await deactivateUser("root2", "root", input("now"), ports)).ok).toBe(true);

  // root2 is now Deactivated, so root is the last working Administrator.
  expect(await deactivateUser("root", "root2", input("now"), ports)).toEqual({ ok: false, error: "The last Administrator cannot be deactivated." });
  expect(await refused("root")).toBe(false);
  expect(audits.at(-1)).toMatchObject({ outcome: "FAILURE", detail: "Refused, last working Administrator" });
  await reactivateUser("root2", "root", ports);
  await db.query(`UPDATE "User" SET "isDeleted" = false WHERE id = 'ceo'`);
});

it("refuses a CEO before touching anyone", async () => {
  expect(await deactivateUser("ada", "ceo", input("now"), ports)).toEqual({ ok: false, error: "You are not allowed to manage Users." });
  expect(await refused("ada")).toBe(false);
  expect(await reactivateUser("ada", "ceo", ports)).toEqual({ ok: false, error: "You are not allowed to manage Users." });
});

it("does not accept HRMS-only or unknown reasons, or an over-long remark, at the database", async () => {
  await expect(db.query(`UPDATE "User" SET "cutOffReason" = 'Quit' WHERE id = 'ada'`)).rejects.toThrow();
  await expect(db.query(`UPDATE "User" SET "cutOffRemark" = $1 WHERE id = 'ada'`, ["x".repeat(301)])).rejects.toThrow();
  await db.query(`UPDATE "User" SET "cutOffReason" = 'Other', "cutOffRemark" = $1 WHERE id = 'ada'`, ["x".repeat(300)]);
  await db.query(`UPDATE "User" SET "cutOffReason" = NULL, "cutOffRemark" = NULL WHERE id = 'ada'`);
});

// --- Notices to HRMS (ticket #357) ---
const outbox = async () => (await db.query<{ id: string; userId: string; payload: Record<string, unknown> }>(`SELECT id, "userId", payload FROM "AccessCutOffNotice" ORDER BY "createdAt", id`)).rows;
const reset = async () => { await db.exec(`DELETE FROM "AccessCutOffNotice"; UPDATE "User" SET "cutOffAt" = NULL, "cutOffReason" = NULL, "cutOffRequestedBy" = NULL, "cutOffRemark" = NULL, "cutOffSetAt" = NULL`); notices.length = 0; clock = new Date("2026-12-10T02:00:00Z"); };

it("queues exactly one notice for a deactivation, with the stated fields and never the remark", async () => {
  await reset();
  const remark = "Confidential cash variance note";
  expect((await deactivateUser("ada", "root", input("now", { remark }), ports)).ok).toBe(true);

  const [row, ...rest] = await outbox();
  expect(rest).toEqual([]);
  expect(row.payload).toEqual({
    id: row.id, reference: null, workEmail: "ada@brenraphaels.ph", state: "deactivated", cutOffAt: "2026-12-10T02:00:00.000Z",
    reason: "Suspended", actor: "Root Admin", occurredAt: "2026-12-10T02:00:00.000Z",
  });
  expect(notices).toEqual([row.payload]);
  expect(JSON.stringify(row)).not.toContain("Confidential");
  expect(JSON.stringify(notices)).not.toContain(remark);
});

it("tells HRMS the Account request reference when the User came from one, and the work email always", async () => {
  await reset();
  await db.query(`INSERT INTO "System" (id,name,url,"backendSecretHash") VALUES ('hrms','HRMS','https://hrms.test','x') ON CONFLICT DO NOTHING`);
  await db.exec(`INSERT INTO "AccountRequest" (id,reference,"sourceSystemId","personName","workEmail","personalEmail",position,branch,"startDate","roleId","moduleIds","neededFrom","requesterName",status,"createdUserId","updatedAt")
    VALUES ('a1','RQ-0007','hrms','Ben Reyes','ben@brenraphaels.ph','b@example.com','Staff','Main','2026-12-01','staff','{}','2026-11-30','HR','created','ben',now())`);

  await deactivateUser("ben", "root", input("now"), ports);

  expect((await outbox())[0].payload).toMatchObject({ reference: "RQ-0007", workEmail: "ben@brenraphaels.ph" });
});

it("says scheduled for a future moment, sends one notice when it replaces another, and reactivated when it is lifted", async () => {
  await reset();
  await deactivateUser("ada", "root", input("2026-12-12T18:00"), ports);
  await deactivateUser("ada", "root", input("2026-12-14T09:30", { reason: "Other" }), ports);
  await reactivateUser("ada", "root", ports);

  const states = (await outbox()).map((row) => row.payload);
  expect(states.map((payload) => payload.state)).toEqual(["scheduled", "scheduled", "reactivated"]);
  expect(states[0]).toMatchObject({ cutOffAt: "2026-12-12T10:00:00.000Z", reason: "Suspended" });
  expect(states[1]).toMatchObject({ cutOffAt: "2026-12-14T01:30:00.000Z", reason: "Other" });
  expect(states[2]).toMatchObject({ cutOffAt: null, reason: null, actor: "Root Admin" });
  expect(notices).toHaveLength(3);
  expect(new Set((await outbox()).map((row) => row.id)).size).toBe(3);
});

it("queues nothing for a refusal, a CEO, a repeat reactivation or an HRMS cut-off", async () => {
  await reset();
  await deactivateUser("root", "root", input("now"), ports);
  await deactivateUser("gone", "root", input("now"), ports);
  await deactivateUser("ada", "ceo", input("now"), ports);
  await reactivateUser("ada", "root", ports);
  await createCutOffStore({ query }).setCutOff("ada", clock, clock, "Resigned", "HR Manager");

  expect(await outbox()).toEqual([]);
  expect(notices).toEqual([]);
});
