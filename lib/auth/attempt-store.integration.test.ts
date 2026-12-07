import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Prisma } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import { createPgAttemptStore } from "./attempt-store";

const db = new PGlite();
const query = async <T>(sql: Prisma.Sql): Promise<T[]> => (await db.query<T>(sql.text, [...sql.values])).rows;
const store = createPgAttemptStore({ query });
const t0 = new Date("2026-12-08T10:00:00Z");
const at = (seconds: number) => new Date(t0.getTime() + seconds * 1000);

beforeAll(async () => {
  await db.exec(readFileSync("prisma/migrations/20261211000000_auth_attempt_counter/migration.sql", "utf8"));
});
beforeEach(async () => { await db.exec(`DELETE FROM "AuthAttemptCounter"`); });
afterAll(async () => { await db.close(); });

it("counts within a window", async () => {
  expect((await store.increment("k", 900, t0)).count).toBe(1);
  expect(await store.increment("k", 900, at(10))).toEqual({ count: 2, windowStartedAt: t0 });
});

it("starts a new window of 1 exactly when the old one ends", async () => {
  await store.increment("k", 900, t0);
  await store.increment("k", 900, t0);
  expect(await store.increment("k", 900, at(900))).toEqual({ count: 1, windowStartedAt: at(900) });
});

it("gives concurrent increments distinct counts", async () => {
  const counts = await Promise.all(Array.from({ length: 10 }, () => store.increment("k", 900, t0)));
  expect(counts.map((counter) => counter.count).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

it("reads and removes counters", async () => {
  await store.increment("a", 900, t0);
  await store.increment("b", 900, t0);
  expect([...(await store.read(["a", "missing"])).keys()]).toEqual(["a"]);
  await store.remove("a");
  expect((await store.read(["a", "b"])).size).toBe(1);
  expect((await store.read([])).size).toBe(0);
});

it("gives one attempt back without going below zero", async () => {
  await store.increment("k", 900, t0);
  await store.increment("k", 900, t0);
  await store.decrement("k");
  expect((await store.read(["k"])).get("k")?.count).toBe(1);
  await store.decrement("k");
  await store.decrement("k");
  await store.decrement("missing");
  expect((await store.read(["k"])).get("k")?.count).toBe(0);
});

it("deletes only counters past the longest window", async () => {
  await store.increment("old", 900, t0);
  await store.increment("new", 900, at(1));
  expect(await store.deleteExpired(at(3600))).toBe(1);
  expect([...(await store.read(["old", "new"])).keys()]).toEqual(["new"]);
});
