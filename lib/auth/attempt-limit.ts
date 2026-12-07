import { createHash } from "node:crypto";

/**
 * Attempt limit (ticket #372): how many failed sign-ins or reset requests the Portal
 * accepts within a fixed window before refusing with "Too many attempts". A Username
 * is never refused for every address, so nobody can lock a real User out.
 */
export type Scope =
  | "login-address"
  | "login-pair"
  | "login-username"
  | "forgot-address"
  | "forgot-email"
  | "reset-address";

export type LimitRule = { scope: Scope; value: string; max: number; windowSeconds: number; blocks: boolean };
export type Counter = { count: number; windowStartedAt: Date };

/** Where counts live. `increment` starts a new window of 1 once the old one has ended. */
export interface AttemptStore {
  read(keys: string[]): Promise<Map<string, Counter>>;
  increment(key: string, windowSeconds: number, now: Date): Promise<Counter>;
  /** Gives one attempt back, never below zero; the window is unchanged. */
  decrement(key: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export type LimitDecision = { allowed: true } | { allowed: false; rule: LimitRule; retryAfterSeconds: number };

const MINUTE = 60;
const HOUR = 3600;

/** Stored keys are hashes, so no address, Username or Email reaches the database. */
export function counterKey(rule: LimitRule): string {
  return createHash("sha256").update(`${rule.scope}:${rule.value}`).digest("hex");
}

const addressOf = (address: string | null) => address ?? "unknown";
const rule = (scope: Scope, value: string, max: number, windowSeconds: number, blocks = true): LimitRule =>
  ({ scope, value, max, windowSeconds, blocks });

export const attemptRules = {
  login({ address, username }: { address: string | null; username: string }) {
    const name = username.trim().toUpperCase();
    return {
      address: rule("login-address", addressOf(address), 20, 15 * MINUTE),
      pair: rule("login-pair", `${addressOf(address)}|${name}`, 5, 15 * MINUTE),
      // Never refuses: reaching it only records an Audit Event about spread-out guessing.
      username: rule("login-username", name, 50, HOUR, false),
    };
  },
  forgot({ address, email }: { address: string | null; email: string }) {
    return {
      address: rule("forgot-address", addressOf(address), 5, HOUR),
      email: rule("forgot-email", email.trim().toLowerCase(), 3, HOUR),
    };
  },
  reset({ address }: { address: string | null }) {
    return { address: rule("reset-address", addressOf(address), 10, 15 * MINUTE) };
  },
};

const windowEnd = (counter: Counter, windowSeconds: number) =>
  counter.windowStartedAt.getTime() + windowSeconds * 1000;

export function createAttemptLimiter(store: AttemptStore, now: () => Date = () => new Date()) {
  return {
    /**
     * Counts the attempt against every rule first, then decides: a blocking rule refuses
     * once its count passes `max`. Counting first means attempts made at the same moment,
     * on any replica, can't all slip under the limit. A refusal is counted too, but the
     * window never moves, so the block still ends when the window does.
     */
    async attempt(rules: LimitRule[]): Promise<{ decision: LimitDecision; counts: Map<Scope, number> }> {
      const at = now();
      const counters = await Promise.all(
        rules.map(async (candidate) => [candidate, await store.increment(counterKey(candidate), candidate.windowSeconds, at)] as const),
      );
      let refused: { rule: LimitRule; retryAfterSeconds: number } | null = null;

      for (const [candidate, counter] of counters) {
        if (!candidate.blocks || counter.count <= candidate.max) continue;
        const retryAfterSeconds = Math.max(1, Math.ceil((windowEnd(counter, candidate.windowSeconds) - at.getTime()) / 1000));
        if (!refused || retryAfterSeconds > refused.retryAfterSeconds) refused = { rule: candidate, retryAfterSeconds };
      }

      return {
        decision: refused ? { allowed: false, ...refused } : { allowed: true },
        counts: new Map(counters.map(([candidate, counter]) => [candidate.scope, counter.count])),
      };
    },

    /** Gives an attempt back, for one that turned out not to be a failure (a successful sign-in). */
    async release(rules: LimitRule[]): Promise<void> {
      await Promise.all(rules.map((candidate) => store.decrement(counterKey(candidate))));
    },

    async clear(candidate: LimitRule): Promise<void> {
      await store.remove(counterKey(candidate));
    },
  };
}

export type AttemptLimiter = ReturnType<typeof createAttemptLimiter>;

export function tooManyAttemptsMessage(retryAfterSeconds: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return `Too many attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
}

/** In-memory store with the same window semantics as the Postgres one, for tests. */
export function createMemoryAttemptStore(): AttemptStore {
  const counters = new Map<string, Counter>();
  return {
    async read(keys) {
      return new Map(keys.flatMap((key) => (counters.has(key) ? [[key, counters.get(key)!] as const] : [])));
    },
    async increment(key, windowSeconds, now) {
      const existing = counters.get(key);
      const next = existing && now.getTime() < windowEnd(existing, windowSeconds)
        ? { count: existing.count + 1, windowStartedAt: existing.windowStartedAt }
        : { count: 1, windowStartedAt: now };
      counters.set(key, next);
      return next;
    },
    async decrement(key) {
      const existing = counters.get(key);
      if (existing) counters.set(key, { ...existing, count: Math.max(0, existing.count - 1) });
    },
    async remove(key) {
      counters.delete(key);
    },
  };
}
