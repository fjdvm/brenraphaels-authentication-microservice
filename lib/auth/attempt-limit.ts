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
    /** Reads counts without changing them; only blocking rules can refuse. */
    async check(rules: LimitRule[]): Promise<LimitDecision> {
      const blocking = rules.filter((candidate) => candidate.blocks);
      const counters = await store.read(blocking.map(counterKey));
      const at = now().getTime();
      let refused: { rule: LimitRule; retryAfterSeconds: number } | null = null;

      for (const candidate of blocking) {
        const counter = counters.get(counterKey(candidate));
        if (!counter || counter.count < candidate.max) continue;
        const end = windowEnd(counter, candidate.windowSeconds);
        if (at >= end) continue;
        const retryAfterSeconds = Math.ceil((end - at) / 1000);
        if (!refused || retryAfterSeconds > refused.retryAfterSeconds) refused = { rule: candidate, retryAfterSeconds };
      }

      return refused ? { allowed: false, ...refused } : { allowed: true };
    },

    /** Counts one attempt against every rule and returns each rule's new count. */
    async record(rules: LimitRule[]): Promise<Map<Scope, number>> {
      const at = now();
      const counts = await Promise.all(
        rules.map(async (candidate) => [candidate.scope, (await store.increment(counterKey(candidate), candidate.windowSeconds, at)).count] as const),
      );
      return new Map(counts);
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
    async remove(key) {
      counters.delete(key);
    },
  };
}
