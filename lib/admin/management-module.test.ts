import { describe, expect, it } from "vitest";

import { MANAGEMENT_REFUSAL, managementRefused } from "./management-module";

describe("who may hold the CREOMS Management Module", () => {
  it.each(["CRMS Manager", "CREOMS Manager", "Manager", "General Manager", "CEO", "VP", "Vice President", "Admin", "Super Admin"])(
    "allows %s",
    (role) => expect(managementRefused(role, true)).toBe(false),
  );

  it.each(["Staff/Employee", "Cashier", "IMS Manager", null])("refuses %s", (role) => {
    expect(managementRefused(role, true)).toBe(true);
  });

  it("never refuses a selection without Management", () => {
    expect(managementRefused("Staff/Employee", false)).toBe(false);
  });

  it("names who may hold it", () => {
    expect(MANAGEMENT_REFUSAL).toBe("The Management Module can only be given to a Manager-level Role or an Admin.");
  });
});
