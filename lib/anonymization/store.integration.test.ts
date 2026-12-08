import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Prisma } from "@prisma/client";
import { afterAll, beforeAll, expect, it } from "vitest";
import { anonymizeDeletedUsers } from "./run";
import { dueBefore } from "./rule";
import { createAnonymizeStore } from "./store";

const db = new PGlite();
const query = async <T>(sql: Prisma.Sql): Promise<T[]> => (await db.query<T>(sql.text, [...sql.values])).rows;
const store = createAnonymizeStore({ query });
const now = new Date("2026-12-10T00:00:00Z");
const cutoff = dueBefore(now, 365);
const uuid = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const audits: unknown[] = [];

beforeAll(async () => {
  for (const migration of ["20261003000000_init", "20261005000000_administrator_role_authority", "20261007000000_system_handoff", "20261112000000_module_retirement", "20261114000000_account_requests", "20261115000000_account_request_fulfillment", "20261116000000_account_request_decline", "20261206000000_user_access_cutoff", "20261208000000_user_manual_deactivation", "20261209000000_access_cutoff_notice", "20261210000000_user_anonymized_at"]) {
    await db.exec(readFileSync(`prisma/migrations/${migration}/migration.sql`, "utf8"));
  }
  await db.exec(`
    CREATE SCHEMA neon_auth;
    CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY, name text, email text, image text, "updatedAt" timestamp);
    CREATE TABLE neon_auth.session (id serial PRIMARY KEY, "userId" uuid);
    CREATE TABLE neon_auth.account (id serial PRIMARY KEY, "userId" uuid, password text);
    CREATE TABLE neon_auth.verification (id serial PRIMARY KEY, identifier text);
    INSERT INTO "Role" (id,name,"isAdministrator") VALUES ('staff','Staff',false);
    INSERT INTO "User" (id,username,email,"firstName","lastName","roleId","neonAuthUserId","isDeleted","deletedAt","cutOffRemark") VALUES
      ('old','2026-OL-001','old@brenraphaels.ph','Old','Gone','staff','${uuid(1)}',true,'2025-12-01T00:00:00Z','private remark'),
      ('young','2026-YG-002','young@brenraphaels.ph','Young','Gone','staff','${uuid(2)}',true,'2026-06-01T00:00:00Z',NULL),
      ('restored','2026-RS-003','restored@brenraphaels.ph','Rest','Ored','staff','${uuid(3)}',false,NULL,NULL),
      ('disabled','2026-DS-004','disabled@brenraphaels.ph','Dis','Abled','staff','${uuid(4)}',false,NULL,NULL);
    UPDATE "User" SET "cutOffAt" = '2025-01-01T00:00:00Z' WHERE id = 'disabled';
    INSERT INTO "AccessCutOffNotice" (id,"userId",payload) VALUES ('n1','old','{"workEmail":"old@brenraphaels.ph"}');
    INSERT INTO neon_auth."user" (id,name,email) VALUES
      ('${uuid(1)}','Old Gone','old@brenraphaels.ph'),('${uuid(2)}','Young Gone','young@brenraphaels.ph'),
      ('${uuid(3)}','Rest Ored','restored@brenraphaels.ph'),('${uuid(4)}','Dis Abled','disabled@brenraphaels.ph');
    INSERT INTO neon_auth.session ("userId") VALUES ('${uuid(1)}'),('${uuid(2)}');
    INSERT INTO neon_auth.account ("userId",password) VALUES ('${uuid(1)}','hash1'),('${uuid(2)}','hash2');
    INSERT INTO neon_auth.verification (identifier) VALUES ('old@brenraphaels.ph'),('young@brenraphaels.ph');
  `);
});
afterAll(() => db.close());

const row = async (id: string) => (await db.query<Record<string, unknown>>(`SELECT username,email,"firstName","lastName","cutOffRemark","anonymizedAt","isDeleted" FROM "User" WHERE id=$1`, [id])).rows[0];
const count = async (sql: string) => Number((await db.query<{ n: string }>(sql)).rows[0].n);

it("finds only Users Deleted for the full period", async () => {
  expect(await store.findDueIds(cutoff)).toEqual(["old"]);
});

it("anonymizes the due User everywhere and touches no one else", async () => {
  expect(await anonymizeDeletedUsers({ store, audit: async e => { audits.push(e); }, now: () => now, days: 365 })).toEqual({ due: 1, anonymized: 1, failed: 0 });
  expect(await row("old")).toMatchObject({ username: "deleted-old", email: "deleted-old@anonymized.invalid", firstName: "Deleted", lastName: "User", cutOffRemark: null, isDeleted: true });
  expect((await row("old")).anonymizedAt).toBeInstanceOf(Date);
  const identity = (await db.query<{ name: string; email: string }>(`SELECT name,email FROM neon_auth."user" WHERE id='${uuid(1)}'`)).rows[0];
  expect(identity).toEqual({ name: "Deleted User", email: "deleted-old@anonymized.invalid" });
  expect(await count(`SELECT count(*) n FROM neon_auth.session WHERE "userId"='${uuid(1)}'`)).toBe(0);
  expect(await count(`SELECT count(*) n FROM neon_auth.account WHERE "userId"='${uuid(1)}'`)).toBe(0);
  expect(await count(`SELECT count(*) n FROM neon_auth.verification WHERE identifier='old@brenraphaels.ph'`)).toBe(0);
  expect(await count(`SELECT count(*) n FROM "AccessCutOffNotice" WHERE "userId"='old'`)).toBe(0);
  for (const id of ["young", "restored", "disabled"]) expect((await row(id)).anonymizedAt).toBeNull();
  expect((await row("young")).email).toBe("young@brenraphaels.ph");
  expect(await count(`SELECT count(*) n FROM neon_auth.session WHERE "userId"='${uuid(2)}'`)).toBe(1);
  expect(JSON.stringify(audits)).not.toMatch(/brenraphaels|Gone|Old/);
});

it("changes nothing on a repeat run", async () => {
  expect(await store.anonymize("old", cutoff, now)).toBe(false);
  expect(await anonymizeDeletedUsers({ store, audit: async () => {}, now: () => now, days: 365 })).toEqual({ due: 0, anonymized: 0, failed: 0 });
});

it("leaves a User restored after it was found", async () => {
  await db.exec(`UPDATE "User" SET "isDeleted"=false,"deletedAt"=NULL WHERE id='young'`);
  expect(await store.anonymize("young", dueBefore(new Date("2027-12-10T00:00:00Z"), 365), now)).toBe(false);
  expect((await row("young")).email).toBe("young@brenraphaels.ph");
});

it("holds the placeholder email and username so they cannot be reissued", async () => {
  await expect(db.exec(`UPDATE "User" SET email='deleted-old@anonymized.invalid' WHERE id='restored'`)).rejects.toThrow(/unique|duplicate/i);
  await expect(db.exec(`UPDATE "User" SET username='deleted-old' WHERE id='restored'`)).rejects.toThrow(/unique|duplicate/i);
});
