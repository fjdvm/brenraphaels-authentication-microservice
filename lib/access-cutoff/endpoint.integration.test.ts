import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Prisma } from "@prisma/client";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { AuditEventInput } from "@/lib/audit/events";
import { hashToken } from "../integrations/tokens";
import { stubNotificationsService } from "../notifications/test-support";
import { handleCutOff } from "./endpoint";
import { handleWithdraw } from "./withdraw";
import { isRefused } from "./rule";
import { createCutOffStore } from "./store";

const db = new PGlite();
const audits: AuditEventInput[] = [];
let clock = new Date("2026-12-10T10:00:00Z");
const store = createCutOffStore({ async query<T>(sql: Prisma.Sql): Promise<T[]> { return (await db.query<T>(sql.text, [...sql.values])).rows; } });
const notices = stubNotificationsService();
const ports = { ...store, audit: async (event: AuditEventInput) => { audits.push(event); }, notify: notices.notify, now: () => clock };
const call = (body: unknown, secret = "secret") => handleCutOff(new Request("https://portal.test/api/integrations/users/cut-off", {
  method: "POST", headers: { authorization: `Basic ${Buffer.from(`HRMS:${secret}`).toString("base64")}` }, body: JSON.stringify(body),
}), ports);
const withdraw = (body: unknown) => handleWithdraw(new Request("https://portal.test/api/integrations/users/cut-off/withdraw", {
  method: "POST", headers: { authorization: `Basic ${Buffer.from("HRMS:secret").toString("base64")}` }, body: JSON.stringify(body),
}), ports);
const ask = (over: Record<string, unknown> = {}) => ({ workEmail: "ada@brenraphaels.ph", reason: "Resigned", requestedBy: { name: "HR Manager" }, ...over });
const row = async (id: string) => (await db.query<{ cutOffAt: Date | null; cutOffReason: string | null; cutOffRequestedBy: string | null; username: string; email: string; isDeleted: boolean }>(
  `SELECT "cutOffAt", "cutOffReason", "cutOffRequestedBy", username, email, "isDeleted" FROM "User" WHERE id = $1`, [id])).rows[0];

beforeAll(async () => {
  for (const migration of ["20261003000000_init", "20261005000000_administrator_role_authority", "20261007000000_system_handoff", "20261112000000_module_retirement", "20261114000000_account_requests", "20261115000000_account_request_fulfillment", "20261116000000_account_request_decline", "20261206000000_user_access_cutoff", "20261208000000_user_manual_deactivation"]) {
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
      ('root2','2026-AB-004','root2@brenraphaels.ph','Second','Admin','admin','auth-root2',false,false),
      ('cy','2026-CY-005','cy@brenraphaels.ph','Cy','Lim','staff','auth-cy',false,false),
      ('dee','2026-DE-006','dee@brenraphaels.ph','Dee','Cruz','staff','auth-dee',false,false);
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

const EOD = "2026-12-31T15:59:59.000Z"; // the end of 31 Dec in Manila

it("schedules a future cut-off: working until the moment, refused at and after it, and nothing is pushed", async () => {
  clock = new Date("2026-12-20T00:00:00Z");
  const scheduled = await call(ask({ workEmail: "cy@brenraphaels.ph", cutOffAt: EOD }));
  expect([scheduled.status, await scheduled.json()]).toEqual([200, { status: "scheduled", cutOffAt: EOD }]);
  const stored = (await row("cy")).cutOffAt;
  expect(isRefused({ isDeleted: false, cutOffAt: stored }, new Date("2026-12-31T15:59:58Z"))).toBe(false);
  expect(isRefused({ isDeleted: false, cutOffAt: stored }, new Date(EOD))).toBe(true);
  expect(audits.at(-1)).toMatchObject({ action: "user.access_cutoff_requested", targetUserId: "cy", outcome: "SUCCESS", detail: "Resigned: scheduled" });
});

it("replaces a scheduled cut-off with a later call, and treats a past moment as now", async () => {
  const replaced = await call(ask({ workEmail: "cy@brenraphaels.ph", cutOffAt: "2027-01-15T15:59:59.000Z", reason: "Resigned" }));
  expect(await replaced.json()).toEqual({ status: "scheduled", cutOffAt: "2027-01-15T15:59:59.000Z" });
  const past = await call(ask({ workEmail: "dee@brenraphaels.ph", cutOffAt: "2026-01-01T00:00:00Z", reason: "Terminated" }));
  expect(await past.json()).toEqual({ status: "disabled", cutOffAt: clock.toISOString() });
  expect((await call(ask({ workEmail: "dee@brenraphaels.ph", cutOffAt: "not a date" }))).status).toBe(400);
});

it("withdraws a cut-off, restoring access, and repeating it succeeds without a second log", async () => {
  const before = audits.length;
  const first = await withdraw({ workEmail: "dee@brenraphaels.ph" });
  expect([first.status, await first.json()]).toEqual([200, { status: "active" }]);
  expect(await row("dee")).toMatchObject({ cutOffAt: null, cutOffReason: null, cutOffRequestedBy: null, username: "2026-DE-006" });
  expect(audits).toHaveLength(before + 1);
  expect(audits.at(-1)).toEqual({ action: "user.access_cutoff_withdrawn", targetUserId: "dee", systemActor: { id: "hrms", name: "HRMS" }, outcome: "SUCCESS" });
  expect(await (await withdraw({ workEmail: "dee@brenraphaels.ph" })).json()).toEqual({ status: "active" });
  expect(await (await withdraw({ workEmail: "gone@brenraphaels.ph" })).json()).toEqual({ status: "deleted" });
  expect((await withdraw({ workEmail: "nobody@brenraphaels.ph" })).status).toBe(404);
  expect((await withdraw({})).status).toBe(400);
  expect(audits).toHaveLength(before + 1);
});

it("tells every Administrator on a disable or a schedule, and never fails the call when the notice cannot be sent", async () => {
  expect(notices.sent.map(sent => sent.title)).toContain("Access cut-off scheduled by HRMS");
  expect(notices.sent.map(sent => sent.title)).toContain("Access cut off by HRMS");
  const recipients = notices.sent.filter(sent => sent.title.startsWith("Access cut-off scheduled")).flatMap(sent => sent.userIds);
  expect([...new Set(recipients)].sort()).toEqual(["root", "root2"]);
  expect(JSON.stringify(notices.sent)).not.toMatch(/Cy|Lim|@/);
  const down = stubNotificationsService({ down: true });
  const response = await handleCutOff(new Request("https://portal.test/x", { method: "POST", headers: { authorization: `Basic ${Buffer.from("HRMS:secret").toString("base64")}` }, body: JSON.stringify(ask({ workEmail: "dee@brenraphaels.ph", reason: "AWOL" })) }), { ...ports, notify: down.notify });
  expect([response.status, (await response.json()).status]).toEqual([200, "disabled"]);
});
