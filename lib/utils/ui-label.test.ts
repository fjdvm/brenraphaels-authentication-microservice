import { expect, it } from "vitest";

import { moduleLabel, uiLabel } from "./ui-label";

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
