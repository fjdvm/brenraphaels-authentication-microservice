import { describe, expect, it } from "vitest";

import { isModuleAllowed, isSystemAllowed, pruneToRole } from "./role-system-access";

const SYSTEMS = ["CRMS", "HRMS", "IMS", "POS"];

describe("Role-limited System access", () => {
  it.each([
    ["CRMS Manager", "CRMS"],
    ["POS Manager", "POS"],
    ["HRMS Manager", "HRMS"],
    ["IMS Manager", "IMS"],
    ["Cashier", "POS"],
    ["QA Officer", "IMS"],
    ["Head Cook", "IMS"],
  ])("%s may only be given %s", (role, only) => {
    for (const system of SYSTEMS) expect(isSystemAllowed(role, system)).toBe(system === only);
  });

  it.each(["Admin", "CEO", "VP", "General Manager", "Staff/Employee"])("%s may be given every System", (role) => {
    for (const system of SYSTEMS) expect(isSystemAllowed(role, system)).toBe(true);
  });

  it("limits nothing before a Role is chosen", () => {
    for (const system of SYSTEMS) expect(isSystemAllowed(null, system)).toBe(true);
    expect(isModuleAllowed(null, "CRMS", "Management")).toBe(true);
  });

  it("keeps CREOMS Management from Staff/Employee but not from a CREOMS Manager", () => {
    expect(isModuleAllowed("Staff/Employee", "CRMS", "Management")).toBe(false);
    expect(isModuleAllowed("Staff/Employee", "CRMS", "Orders")).toBe(true);
    expect(isModuleAllowed("CRMS Manager", "CRMS", "Management")).toBe(true);
    expect(isModuleAllowed("Admin", "CRMS", "Management")).toBe(true);
  });

  it("offers CREOMS Returns (Refund requests) only to Manager-level Roles (owner's decision, 2026-12-13)", () => {
    expect(isModuleAllowed("Staff/Employee", "CRMS", "Returns")).toBe(false);
    for (const role of ["CRMS Manager", "CREOMS Manager", "General Manager", "CEO", "VP", "Admin"]) expect(isModuleAllowed(role, "CRMS", "Returns")).toBe(true);
  });

  it("drops the Modules a Role may not hold", () => {
    const systems = [
      { id: "s-crms", name: "CRMS", modules: [{ id: "c-orders", name: "Orders" }, { id: "c-mgmt", name: "Management" }] },
      { id: "s-pos", name: "POS", modules: [{ id: "p-sales", name: "Sales Processing" }] },
    ];
    expect(pruneToRole("Cashier", systems, ["c-orders", "p-sales"])).toEqual(["p-sales"]);
    expect(pruneToRole("Staff/Employee", systems, ["c-orders", "c-mgmt", "p-sales"])).toEqual(["c-orders", "p-sales"]);
    expect(pruneToRole("General Manager", systems, ["c-orders", "c-mgmt", "p-sales"])).toEqual(["c-orders", "c-mgmt", "p-sales"]);
  });
});
