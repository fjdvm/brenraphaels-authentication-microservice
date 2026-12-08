import { expect, it } from "vitest";
import { isDisabled, isRefused } from "./rule";

const now = new Date("2026-12-10T10:00:00Z");

it("is disabled from the cut-off moment on, not before", () => {
  expect(isDisabled(null, now)).toBe(false);
  expect(isDisabled(new Date("2026-12-10T10:00:01Z"), now)).toBe(false);
  expect(isDisabled(new Date("2026-12-10T10:00:00Z"), now)).toBe(true);
  expect(isDisabled(new Date("2026-12-01T00:00:00Z"), now)).toBe(true);
});

it("refuses a Deleted or Disabled User and nobody else", () => {
  expect(isRefused({ isDeleted: false }, now)).toBe(false);
  expect(isRefused({ isDeleted: true }, now)).toBe(true);
  expect(isRefused({ isDeleted: false, cutOffAt: new Date("2026-12-09T00:00:00Z") }, now)).toBe(true);
  expect(isRefused({ isDeleted: false, cutOffAt: new Date("2026-12-11T00:00:00Z") }, now)).toBe(false);
});
