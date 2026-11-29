import { expect, it } from "vitest";

import { moduleLabel, sortModules, uiLabel } from "./ui-label";

it("shows CRMS as CREOMS, whole word only, and leaves everything else alone", () => {
  expect(uiLabel("CRMS")).toBe("CREOMS");
  expect(uiLabel("CRMS Manager")).toBe("CREOMS Manager");
  expect(uiLabel("CREOMS Manager")).toBe("CREOMS Manager");
  expect(uiLabel("HRMS")).toBe("HRMS");
  expect(uiLabel("XCRMSX")).toBe("XCRMSX");
});

it("shows CREOMS Dashboard as Overview and Tickets as Customer Support, other Systems unchanged", () => {
  expect(moduleLabel("CRMS", "Dashboard")).toBe("Overview");
  expect(moduleLabel("CRMS", "Tickets")).toBe("Customer Support");
  expect(moduleLabel("CRMS", "Orders")).toBe("Orders");
  expect(moduleLabel("HRMS", "Dashboard")).toBe("Dashboard");
  expect(moduleLabel("IMS", "Dashboard")).toBe("Dashboard");
});

it("orders CREOMS Modules as the CREOMS sidebar does, Overview first, and leaves other Systems alone", () => {
  const names = ["Tickets", "Reports", "Orders", "Dashboard", "Customer Profiles", "Management", "Feedback", "Zeta"];
  expect(sortModules("CRMS", names.map((name) => ({ name }))).map((m) => m.name)).toEqual(
    ["Dashboard", "Customer Profiles", "Orders", "Tickets", "Feedback", "Reports", "Management", "Zeta"],
  );
  expect(sortModules("POS", [{ name: "B" }, { name: "A" }]).map((m) => m.name)).toEqual(["B", "A"]);
});
