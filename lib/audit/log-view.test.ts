import { describe, expect, it } from "vitest";

import type { AuditLogEntry } from "./audit-logs";
import { entrySystems, viewEntries } from "./log-view";

const entry = (id: string, overrides: Partial<AuditLogEntry>): AuditLogEntry => ({
  id,
  occurredAt: new Date("2026-12-01T00:00:00Z"),
  system: "Portal",
  action: "Signed in",
  actionValue: "user.login",
  actor: "Jude Nitram",
  target: "",
  outcome: "SUCCESS",
  description: "",
  ...overrides,
});

const entries = [
  entry("a", { occurredAt: new Date("2026-12-02T00:00:00Z"), action: "Signed out", actor: "Ana Bautista" }),
  entry("b", { occurredAt: new Date("2026-12-03T00:00:00Z"), system: "CRMS", outcome: "FAILURE", actor: "Fitz Martin" }),
  entry("c", { occurredAt: new Date("2026-12-01T00:00:00Z"), action: "Changed password" }),
];
const ids = (list: AuditLogEntry[]) => list.map((item) => item.id);

describe("viewEntries", () => {
  it("sorts by time either way, by action, and by user", () => {
    expect(ids(viewEntries(entries, {}, "newest"))).toEqual(["b", "a", "c"]);
    expect(ids(viewEntries(entries, {}, "oldest"))).toEqual(["c", "a", "b"]);
    expect(ids(viewEntries(entries, {}, "action-asc"))).toEqual(["c", "b", "a"]);
    expect(ids(viewEntries(entries, {}, "user-asc"))).toEqual(["a", "b", "c"]);
  });

  it("narrows by outcome and by System", () => {
    expect(ids(viewEntries(entries, { outcome: "FAILURE" }, "newest"))).toEqual(["b"]);
    expect(ids(viewEntries(entries, { system: "Portal" }, "newest"))).toEqual(["a", "c"]);
    expect(ids(viewEntries(entries, { outcome: "", system: "" }, "newest"))).toEqual(["b", "a", "c"]);
  });

  it("leaves the input untouched", () => {
    viewEntries(entries, {}, "oldest");

    expect(ids(entries)).toEqual(["a", "b", "c"]);
  });
});

describe("entrySystems", () => {
  it("lists each System once, alphabetically", () => {
    expect(entrySystems(entries)).toEqual(["CRMS", "Portal"]);
  });
});
