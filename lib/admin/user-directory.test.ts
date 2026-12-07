import { describe, expect, it } from "vitest";

import { filterUsers, sortUsers, summarizeUsers, withCutOffStatus } from "./user-directory";

const user = (username: string, overrides: Partial<Parameters<typeof filterUsers>[0][number]> = {}) => ({
  id: username,
  username,
  firstName: "Juan",
  lastName: "Dela Cruz",
  email: `${username.toLowerCase()}@example.com`,
  roleName: "Staff / Employee",
  isAdministrator: false,
  status: "Active" as const,
  mustChangePassword: false,
  ...overrides,
});

const users = [
  user("2026-ADMIN-001", { firstName: "Jude", lastName: "Nitram", roleName: "Admin", isAdministrator: true }),
  user("2026-FM-002", { firstName: "Fitz", lastName: "Martin", status: "Awaiting first login" }),
  user("2026-AB-003", { firstName: "Ana", lastName: "Bautista", roleName: "Cashier", status: "Deleted" }),
];

describe("summarizeUsers", () => {
  it("counts every User, those who can log in, live Admins and Deleted Users", () => {
    expect(summarizeUsers(users)).toEqual({ total: 3, active: 2, superAdmins: 1, deactivated: 0, deleted: 1 });
  });

  it("does not count a Deleted Admin as an Admin", () => {
    const deletedAdmin = user("2026-SA-004", { roleName: "Admin", status: "Deleted" });

    expect(summarizeUsers([deletedAdmin]).superAdmins).toBe(0);
  });
});

describe("Deactivated Users", () => {
  const now = new Date("2026-12-10T00:00:00Z");
  const cutOff = (at: string) => ({ at, reason: "Suspended" as const });
  const mixed = [
    user("2026-AA-001"),
    user("2026-BB-002", { cutOff: cutOff("2026-12-09T00:00:00Z") }),
    user("2026-CC-003", { cutOff: cutOff("2026-12-31T00:00:00Z") }),
    user("2026-DD-004", { status: "Deleted", cutOff: cutOff("2026-12-09T00:00:00Z") }),
  ];

  it("marks a User Deactivated once the cut-off has passed, not before, and leaves a Deleted User Deleted", () => {
    expect(withCutOffStatus(mixed, now).map((entry) => entry.status)).toEqual(["Active", "Deactivated", "Active", "Deleted"]);
    expect(withCutOffStatus(mixed, new Date("2027-01-01T00:00:00Z")).map((entry) => entry.status)).toEqual(["Active", "Deactivated", "Deactivated", "Deleted"]);
  });

  it("counts them apart from Active and Deleted, and lists them on their own tab", () => {
    const marked = withCutOffStatus(mixed, now);
    const all = { query: "", role: "" } as const;

    expect(summarizeUsers(marked)).toEqual({ total: 4, active: 2, superAdmins: 0, deactivated: 1, deleted: 1 });
    expect(filterUsers(marked, { ...all, tab: "deactivated" }).map((entry) => entry.username)).toEqual(["2026-BB-002"]);
    expect(filterUsers(marked, { ...all, tab: "active" }).map((entry) => entry.username)).toEqual(["2026-AA-001", "2026-CC-003"]);
  });
});

describe("filterUsers", () => {
  const all = { tab: "all", query: "", role: "" } as const;
  const usernames = (list: typeof users) => list.map((entry) => entry.username);

  it("shows everyone on the All tab, only Users who can log in on Active, and Deleted Users on Deleted", () => {
    expect(usernames(filterUsers(users, all))).toEqual(["2026-ADMIN-001", "2026-FM-002", "2026-AB-003"]);
    expect(usernames(filterUsers(users, { ...all, tab: "active" }))).toEqual(["2026-ADMIN-001", "2026-FM-002"]);
    expect(usernames(filterUsers(users, { ...all, tab: "deleted" }))).toEqual(["2026-AB-003"]);
  });

  it("searches name, Username and Email, ignoring case and surrounding spaces", () => {
    expect(usernames(filterUsers(users, { ...all, query: "  fitz MARTIN " }))).toEqual(["2026-FM-002"]);
    expect(usernames(filterUsers(users, { ...all, query: "admin-001" }))).toEqual(["2026-ADMIN-001"]);
    expect(usernames(filterUsers(users, { ...all, query: "2026-ab-003@example" }))).toEqual(["2026-AB-003"]);
  });

  it("narrows to one Role, combined with the tab and search", () => {
    expect(usernames(filterUsers(users, { ...all, role: "Cashier" }))).toEqual(["2026-AB-003"]);
    expect(filterUsers(users, { tab: "active", query: "", role: "Cashier" })).toEqual([]);
  });
});

describe("filterUsers by status", () => {
  it("narrows to one status, which the tabs cannot do for Awaiting first login", () => {
    const shown = filterUsers(users, { tab: "all", query: "", role: "", status: "Awaiting first login" });

    expect(shown.map((entry) => entry.username)).toEqual(["2026-FM-002"]);
  });
});

describe("sortUsers", () => {
  const usernames = (list: typeof users) => list.map((entry) => entry.username);

  it("sorts by name either way, by username, and by role then name", () => {
    expect(usernames(sortUsers(users, "name-asc"))).toEqual(["2026-AB-003", "2026-FM-002", "2026-ADMIN-001"]);
    expect(usernames(sortUsers(users, "name-desc"))).toEqual(["2026-ADMIN-001", "2026-FM-002", "2026-AB-003"]);
    expect(usernames(sortUsers(users, "username-asc"))).toEqual(["2026-AB-003", "2026-ADMIN-001", "2026-FM-002"]);
    expect(usernames(sortUsers(users, "role-asc"))).toEqual(["2026-ADMIN-001", "2026-AB-003", "2026-FM-002"]);
  });

  it("leaves the input untouched", () => {
    const before = usernames(users);
    sortUsers(users, "name-desc");

    expect(usernames(users)).toEqual(before);
  });
});
