import { describe, expect, it } from "vitest";

import { createUserSchema, fieldErrorsFrom } from "./user";

const valid = { firstName: "Juan", lastName: "Dela Cruz", email: "juan@example.com", roleId: "r", moduleIds: [] };

function errorsFor(input: Partial<typeof valid>) {
  const result = createUserSchema.safeParse({ ...valid, ...input });
  return result.success ? {} : fieldErrorsFrom(result.error);
}

describe("Create user validation", () => {
  it("accepts a valid user", () => {
    expect(createUserSchema.safeParse(valid).success).toBe(true);
  });

  it.each([["firstName", "first name"], ["lastName", "last name"]] as const)("refuses numbers in the %s", (field, label) => {
    expect(errorsFor({ [field]: "Ju4n" })[field]).toBe(`The ${label} cannot contain numbers.`);
  });

  it.each(["juan@example.com", "juan@school.edu.ph", "Juan.Cruz@Shop.org"])("accepts %s", (email) => {
    expect(errorsFor({ email }).email).toBeUndefined();
  });

  it.each(["juan@example", "juanexample.com", "juan@", "@example.com", "juan@example.c"])("refuses %s", (email) => {
    expect(errorsFor({ email }).email).toBeDefined();
  });
});
