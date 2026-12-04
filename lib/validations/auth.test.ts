import { describe, expect, it } from "vitest";

import { firstError, resetPasswordSchema } from "./auth";

const reset = (password: string) => resetPasswordSchema.safeParse({ token: "t", password, confirmation: password });
const messages = (password: string) => {
  const result = reset(password);
  return result.success ? [] : result.error.issues.map(({ message }) => message);
};

describe("new password policy", () => {
  it("accepts 8+ characters with an uppercase letter, a number and a special character", () => {
    expect(reset("Passw0rd!").success).toBe(true);
  });

  it.each([
    ["Pa1!", "Use at least 8 characters."],
    ["passw0rd!", "Add at least one uppercase letter."],
    ["Password!", "Add at least one number."],
    ["Passw0rd1", "Add at least one special character."],
  ])("rejects %s with %s", (password, message) => {
    expect(messages(password)).toEqual([message]);
  });

  it("reports every unmet rule in the chips' order", () => {
    const result = reset("ubeubeube");
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(firstError(result.error)).toBe("Add at least one uppercase letter.");
      expect(result.error.issues.map(({ message }) => message)).toEqual([
        "Add at least one uppercase letter.",
        "Add at least one number.",
        "Add at least one special character.",
      ]);
    }
  });
});
