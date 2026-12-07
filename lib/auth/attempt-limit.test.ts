import { beforeEach, describe, expect, it } from "vitest";

import {
  attemptRules,
  counterKey,
  createAttemptLimiter,
  createMemoryAttemptStore,
  tooManyAttemptsMessage,
  type LimitRule,
} from "./attempt-limit";

let clock: Date;
const advance = (seconds: number) => { clock = new Date(clock.getTime() + seconds * 1000); };
let limiter: ReturnType<typeof createAttemptLimiter>;

beforeEach(() => {
  clock = new Date("2026-12-08T10:00:00Z");
  limiter = createAttemptLimiter(createMemoryAttemptStore(), () => clock);
});

const login = () => attemptRules.login({ address: "203.0.113.9", username: "alice" });

describe("attempt limiter", () => {
  it("refuses the pair only once five failures are counted", async () => {
    const { pair } = login();
    for (let i = 0; i < 4; i += 1) await limiter.record([pair]);
    expect(await limiter.check([pair])).toEqual({ allowed: true });

    await limiter.record([pair]);
    expect(await limiter.check([pair])).toEqual({ allowed: false, rule: pair, retryAfterSeconds: 900 });
  });

  it("measures the wait from the start of the window", async () => {
    const { pair } = login();
    for (let i = 0; i < 5; i += 1) await limiter.record([pair]);
    advance(600);
    expect(await limiter.check([pair])).toMatchObject({ allowed: false, retryAfterSeconds: 300 });
  });

  it("starts a new window exactly when the old one ends", async () => {
    const { pair } = login();
    for (let i = 0; i < 5; i += 1) await limiter.record([pair]);
    advance(900);
    expect(await limiter.check([pair])).toEqual({ allowed: true });
    expect((await limiter.record([pair])).get("login-pair")).toBe(1);
  });

  it("never refuses on the per-Username rule", async () => {
    const { username } = login();
    for (let i = 0; i < 60; i += 1) await limiter.record([username]);
    expect(await limiter.check([username])).toEqual({ allowed: true });
  });

  it("clears the pair and leaves the address count", async () => {
    const { address, pair } = login();
    for (let i = 0; i < 5; i += 1) await limiter.record([address, pair]);
    await limiter.clear(pair);

    const counts = await limiter.record([address, pair]);
    expect(counts.get("login-pair")).toBe(1);
    expect(counts.get("login-address")).toBe(6);
  });

  it("reports the longest wait when several rules refuse", async () => {
    const { address, email } = attemptRules.forgot({ address: "203.0.113.9", email: "a@example.test" });
    for (let i = 0; i < 5; i += 1) await limiter.record([address, email]);
    advance(60);
    expect(await limiter.check([email, address])).toMatchObject({ allowed: false, retryAfterSeconds: 3540 });
  });
});

describe("attempt rules", () => {
  it("normalises the Username and puts a missing address in one bucket", () => {
    const loose = attemptRules.login({ address: null, username: " alice " });
    const strict = attemptRules.login({ address: null, username: "ALICE" });
    expect(loose.address.value).toBe("unknown");
    expect(loose.pair.value).toBe("unknown|ALICE");
    expect(counterKey(loose.pair)).toBe(counterKey(strict.pair));
  });

  it("normalises the Email", () => {
    const { email } = attemptRules.forgot({ address: null, email: " A@Example.TEST " });
    expect(email.value).toBe("a@example.test");
  });

  it("stores a hash, never the raw value", () => {
    const key = counterKey(login().pair);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(key).not.toContain("ALICE");
  });

  it.each<[string, LimitRule, number, number, boolean]>([
    ["sign-in per address", login().address, 20, 900, true],
    ["sign-in per address and Username", login().pair, 5, 900, true],
    ["sign-in per Username", login().username, 50, 3600, false],
    ["forgot per address", attemptRules.forgot({ address: "x", email: "e" }).address, 5, 3600, true],
    ["forgot per Email", attemptRules.forgot({ address: "x", email: "e" }).email, 3, 3600, true],
    ["reset per address", attemptRules.reset({ address: "x" }).address, 10, 900, true],
  ])("%s has the agreed limit", (_name, rule, max, windowSeconds, blocks) => {
    expect({ max: rule.max, windowSeconds: rule.windowSeconds, blocks: rule.blocks }).toEqual({ max, windowSeconds, blocks });
  });
});

describe("tooManyAttemptsMessage", () => {
  it("rounds up to whole minutes", () => {
    expect(tooManyAttemptsMessage(30)).toBe("Too many attempts. Try again in 1 minute.");
    expect(tooManyAttemptsMessage(900)).toBe("Too many attempts. Try again in 15 minutes.");
  });
});
