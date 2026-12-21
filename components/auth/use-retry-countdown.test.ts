import { describe, expect, it } from "vitest";

import { formatCountdown } from "./use-retry-countdown";

describe("formatCountdown", () => {
  it.each([
    [900, "15:00"],
    [899, "14:59"],
    [65, "1:05"],
    [5, "0:05"],
    [0, "0:00"],
  ])("formats %i seconds as %s", (seconds, text) => {
    expect(formatCountdown(seconds)).toBe(text);
  });
});
