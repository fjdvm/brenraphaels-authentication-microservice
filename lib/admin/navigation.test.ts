import { describe, expect, it } from "vitest";

import { ADMIN_NAVIGATION, SIDEBAR_NAVIGATION, SIDEBAR_SECTIONS } from "./navigation";

describe("ADMIN_NAVIGATION", () => {
  it("gives every administrative destination a labelled, reachable entry point", () => {
    expect(ADMIN_NAVIGATION.map(({ href, label }) => ({ href, label }))).toEqual([
      { href: "/admin/access", label: "Access" },
      { href: "/admin/users", label: "User Management" },
      { href: "/admin/account-requests", label: "Account Requests" },
      { href: "/admin/system-logs", label: "System Logs" },
    ]);
  });

  it("keeps My logs out of the Administrator-only destinations", () => {
    expect(ADMIN_NAVIGATION.some(({ href }) => href === "/my-logs")).toBe(false);
  });
});

describe("SIDEBAR_NAVIGATION", () => {
  it("adds My logs after the administrative destinations, then Audit log retention", () => {
    expect(SIDEBAR_NAVIGATION.map(({ href, label }) => ({ href, label }))).toEqual([
      { href: "/admin/access", label: "Access" },
      { href: "/admin/users", label: "User Management" },
      { href: "/admin/account-requests", label: "Account Requests" },
      { href: "/admin/system-logs", label: "System Logs" },
      { href: "/my-logs", label: "Activity Log" },
      { href: "/settings/log-retention", label: "Audit Log Retention" },
    ]);
  });
});

describe("SIDEBAR_SECTIONS", () => {
  it("groups the sidebar as Access, MANAGEMENT, AUDIT and SETTINGS", () => {
    expect(
      SIDEBAR_SECTIONS.map(({ label, destinations }) => ({
        label,
        hrefs: destinations.map(({ href }) => href),
      })),
    ).toEqual([
      { label: undefined, hrefs: ["/admin/access"] },
      { label: "Management", hrefs: ["/admin/users", "/admin/account-requests"] },
      { label: "Audit", hrefs: ["/admin/system-logs", "/my-logs"] },
      { label: "Settings", hrefs: ["/settings/log-retention"] },
    ]);
  });
});
