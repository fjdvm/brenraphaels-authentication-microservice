import { describe, expect, it } from "vitest";

import { accessFor, canOpenLogRetention, canReadShopSettings, canView, canWrite } from "./role-authority";

describe("role authority", () => {
  it.each([
    ["Admin", "full", true, true],
    ["CEO", "view", true, false],
    ["General Manager", "none", false, false],
    ["Super Admin", "none", false, false],
    ["toString", "none", false, false],
  ] as const)("%s has %s access", (role, access, read, write) => {
    expect(accessFor(role)).toBe(access);
    expect(canView(role)).toBe(read);
    expect(canWrite(role)).toBe(write);
  });

  it("lets CRMS managers read shop Settings but never write", () => {
    expect(canReadShopSettings("CRMS Manager")).toBe(true);
    expect(canWrite("CRMS Manager")).toBe(false);
    expect(canReadShopSettings("Cashier")).toBe(false);
    for (const role of ["General Manager", "VP", "Vice President"]) {
      expect(canReadShopSettings(role)).toBe(true);
      expect(canWrite(role)).toBe(false);
    }
  });

  it("lets Admin, CEO and VP open Audit log retention, and only Admin delete there", () => {
    for (const role of ["Admin", "CEO", "VP", "Vice President"]) expect(canOpenLogRetention(role)).toBe(true);
    for (const role of ["General Manager", "Cashier", "Super Admin", "toString"]) expect(canOpenLogRetention(role)).toBe(false);
    expect(["Admin", "CEO", "VP"].filter(canWrite)).toEqual(["Admin"]);
  });
});
