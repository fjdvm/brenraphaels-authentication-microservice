import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Prisma } from "@prisma/client";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { AuditEventInput } from "@/lib/audit/events";
import { hashToken } from "../integrations/tokens";
import { handleCutOff } from "./endpoint";
import { isRefused } from "./rule";
import { createCutOffStore } from "./store";

const db = new PGlite();
const audits: AuditEventInput[] = [];
let clock = new Date("2026-12-10T10:00:00Z");
const store = createCutOffStore({ async query<T>(sql: Prisma.Sql): Promise<T[]> { return (await db.query<T>(sql.text, [...sql.values])).rows; } });
const ports = { ...store, audit: async (event: AuditEventInput) => { audits.push(event); }, now: () => clock };
const call = (body: unknown, secret = "secret") => handleCutOff(new Request("https://portal.test/api/integrations/users/cut-off", {
  method: "POST", headers: { authorization: `Basic ${Buffer.from(`HRMS:${secret}`).toString("base64")}` }, body: JSON.stringify(body),
}), ports);
const ask = (over: Record<string, unknown> = {}) => ({ workEmail: "ada@brenraphaels.ph", reason: "Resigned", requestedBy: { name: "HR Manager" }, ...over });
const row = async (id: string) => (await db.query<{ cutOffAt: Date | null; cutOffReason: string | null; cutOffRequestedBy: string | null; username: string; email: string; isDeleted: boolean }>(
  `SELECT "cutOffAt", "cutOffReason", "cutOffRequestedBy", username, email, "isDeleted" FROM "User" WHERE id = $1`, [id])).rows[0];

beforeAll(async () => {
  for (const migration of ["20261003000000_init", "20261005000000_administrator_role_authority", "20261007000000_system_handoff", "20261112000000_module_retirement", "20261114000000_account_requests", "20261115000000_account_request_fulfillment", "20261116000000_account_request_decline", "20261206000000_user_access_cutoff"]) {
    await db.exec(readFileSync(`prisma/migrations/${migration}/migration.sql`, "utf8"));
  }
  await db.query(`INSERT INTO "System" (id,name,url,"backendSecretHash") VALUES ('hrms','HRMS','https://hrms.test',$1)`, [hashToken("secret")]);
  await db.exec(`
    INSERT INTO "Role" (id,name,"isAdministrator") VALUES ('staff','Staff',false),('admin','Admin',true);
    INSERT INTO "User" (id,username,email,"firstName","lastName","roleId","neonAuthUserId","mustChangePassword","isDeleted") VALUES
      ('ada','2026-AS-001','Ada@BrenRaphaels.ph','Ada','Santos','staff','auth-ada',false,false),
      ('ben','2026-BR-002','ben@brenraphaels.ph','Ben','Reyes','staff','auth-ben',false,false),
      ('gone','2026-GD-003','gone@brenraphaels.ph','Gone','Deleted','staff','auth-gone',false,true),
      ('root','2026-ADMIN-001','root@brenraphaels.ph','Root','Admin','admin','auth-root',false,false),
      ('root2','2026-AB-004','root2@brenraphaels.ph','Second','Admin','admin','auth-root2',false,false);
    INSERT INTO "AccountRequest" (id,reference,"sourceSystemId","personName","workEmail","personalEmail",position,branch,"startDate","roleId","moduleIds","neededFrom","requesterName",status,"createdUserId","updatedAt") VALUES
      ('a1','RQ-0007','hrms','Ben Reyes','other@brenraphaels.ph','b@example.com','Staff','Main','2026-12-01','staff','{}','2026-11-30','HR','created','ben',now());
  `);
}, 30000);
afterAll(async () => { await db.close(); });

it("refuses everyone but HRMS and bad input, with the stated answers", async () => {
  expect((await call(ask(), "bad")).status).toBe(401);
  expect((await call({ reason: "Resigned" })).status).toBe(400);
  expect((await call(ask({ reason: "Quit" }))).status).toBe(400);
  expect((await call(ask({ reference: "nope" }))).status).toBe(400);
  const missing = await call(ask({ workEmail: "nobody@brenraphaels.ph" }));
  expect([missing.status, await missing.json()]).toEqual([404, { error: "not-found" }]);
  expect(audits).toEqual([]);
});

it("disables a User now, found by work email in any letter case, and leaves their identity alone", async () => {
  const response = await call(ask());
  expect([response.status, await response.json()]).toEqual([200, { status: "disabled", cutOffAt: "2026-12-10T10:00:00.000Z" }]);
  expect(await row("ada")).toMatchObject({ cutOffReason: "Resigned", cutOffRequestedBy: "HR Manager", username: "2026-AS-001", email: "Ada@BrenRaphaels.ph", isDeleted: false });
  expect(isRefused({ isDeleted: false, cutOffAt: (await row("ada")).cutOffAt }, clock)).toBe(true);
  expect(audits).toEqual([{ action: "user.access_cutoff_requested", targetUserId: "ada", systemActor: { id: "hrms", name: "HRMS" }, outcome: "SUCCESS", detail: "Resigned" }]);
});

it("is safe to repeat: the original moment stays and nothing more is logged", async () => {
  clock = new Date("2026-12-10T12:00:00Z");
  const repeat = await call(ask({ reason: "Terminated" }));
  expect(await repeat.json()).toEqual({ status: "disabled", cutOffAt: "2026-12-10T10:00:00.000Z" });
  expect((await row("ada")).cutOffReason).toBe("Resigned");
  expect(audits).toHaveLength(1);
});

it("finds the User by Account request reference first, then falls back to the work email", async () => {
  const response = await call(ask({ reference: "RQ-0007", workEmail: "someone-else@brenraphaels.ph", reason: "AWOL" }));
  expect([response.status, (await response.json()).status]).toEqual([200, "disabled"]);
  expect((await row("ben")).cutOffReason).toBe("AWOL");
  expect((await call(ask({ reference: "RQ-9999", workEmail: "gone@brenraphaels.ph" }))).status).toBe(200);
});

it("changes nothing for a Deleted User", async () => {
  const response = await call(ask({ workEmail: "gone@brenraphaels.ph" }));
  expect(await response.json()).toEqual({ status: "deleted" });
  expect((await row("gone")).cutOffAt).toBeNull();
});

it("refuses the last working Administrator with 409 and logs it, but allows one when another remains", async () => {
  audits.length = 0;
  expect((await call(ask({ workEmail: "root@brenraphaels.ph" }))).status).toBe(200);
  const last = await call(ask({ workEmail: "root2@brenraphaels.ph" }));
  expect([last.status, await last.json()]).toEqual([409, { error: "last-administrator" }]);
  expect((await row("root2")).cutOffAt).toBeNull();
  expect(audits.map(event => event.outcome)).toEqual(["SUCCESS", "FAILURE"]);
  expect(JSON.stringify(audits)).not.toMatch(/HR Manager|@/);
});

it("answers 503 when the database is unavailable", async () => {
  const broken = { ...ports, findUser: async () => { throw new Error("down"); } };
  const response = await handleCutOff(new Request("https://portal.test/x", { method: "POST", headers: { authorization: `Basic ${Buffer.from("HRMS:secret").toString("base64")}` }, body: JSON.stringify(ask()) }), broken);
  expect([response.status, await response.json()]).toEqual([503, { error: "temporarily_unavailable" }]);
});
