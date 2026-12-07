# Attempt Limit Implementation Plan (Ticket#372)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refuse repeated failed sign-ins and password-reset requests per address and per address + Username, counted in Postgres so both replicas agree, and record each refusal as an Audit Event.

**Architecture:**
- A pure limiter core (`lib/auth/attempt-limit.ts`) holds the rules and runs fixed-window checks over a small `AttemptStore` port.
- A Prisma store (`lib/auth/attempt-limit.server.ts`) implements the port with one atomic upsert per count.
- The three Server Actions in `actions/auth.ts` check the limit before any lookup or Neon call.
- The `/api/auth` proxy refuses direct sign-in and reset POSTs.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before touching routes), Prisma 7 on Neon Postgres, vitest, Neon Auth (`@neondatabase/auth`, better-auth based).

**Spec:** `docs/superpowers/specs/2026-12-08-auth-attempt-limit-design.md`

## Global Constraints

- Limits, verbatim from the spec:

  | Rule | Max | Window | Blocks? |
  |---|---|---|---|
  | `login-address` | 20 | 900 s | yes |
  | `login-pair` | 5 | 900 s | yes |
  | `login-username` | 50 | 3600 s | **no** (Audit Event only) |
  | `forgot-address` | 5 | 3600 s | yes |
  | `forgot-email` | 3 | 3600 s | yes, silently |
  | `reset-address` | 10 | 900 s | yes |

- Refusal copy: `Too many attempts. Try again in N minutes.`
  - N = `Math.ceil(retryAfterSeconds / 60)`, minimum 1.
  - When N is 1, use `1 minute`.
- Refusal Audit Event:
  - `outcome: "FAILURE"`, `detail: "Too many attempts"`, on the flow's existing action (`auth.login`, `auth.password_reset_request`, `auth.password_reset`).
  - It never includes a password or token.
- Per-Username warning: when the `login-username` count reaches exactly 50, record `auth.login` / `FAILURE` / `detail: "Many failed sign-ins for this Username"` once, with `targetUserId` when the User exists.
- Stored keys are `sha256(scope + ":" + value)` in hex. No raw IP, Username or Email reaches the database.
- Normalising values:
  - Username: `trim().toUpperCase()`.
  - Email: `trim().toLowerCase()`.
  - Pair value: `${address}|${USERNAME}`.
  - A missing address becomes `"unknown"`.
- No polling (ADR-0005). Cleanup runs from the existing daily cron, not a timer.
- Before every push: `npx next typegen && npx tsc --noEmit` and `npm test` must both pass.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Rightmost `X-Forwarded-For` hop.** The limiter must count the address the ingress appended, not a client-written one. A request with `X-Forwarded-For: 1.2.3.4, 203.0.113.9` counts as `203.0.113.9` (Task 1 test).
2. **No `X-Forwarded-For` (local dev, scripts).** All such requests share the `"unknown"` bucket and must not throw (Task 1 and Task 4 tests).
3. **Username case and whitespace.** `" alice "` and `"ALICE"` hit the same pair counter, so case changes can't reset the count (Task 2 test).
4. **Window boundary.** At exactly `windowStartedAt + window`, the count restarts at 1 and the attempt is allowed (Task 2 and Task 3 tests).
5. **A refusal doesn't extend itself.** A refused attempt is not counted, so the block ends when the window does, not later (Task 4 test).

---

### Task 1: Trusted client address

**Files:**
- Create: `lib/auth/client-address.ts`, `lib/auth/client-address.server.ts`
- Modify: `lib/audit/audit-logs.server.ts` (`requestContext`, around lines 58-70)
- Test: `lib/auth/client-address.test.ts`

**Interfaces:**
- Produces:
  - `clientAddressFrom(forwardedFor: string | null): string | null`, a pure function.
  - `clientAddress(): Promise<string | null>`, which reads `headers()` and returns `null` outside a request.

- [ ] **Step 1: Write the failing tests**
  - `clientAddressFrom("1.2.3.4, 203.0.113.9")` returns `"203.0.113.9"`.
  - `clientAddressFrom("203.0.113.9")` returns `"203.0.113.9"`.
  - `clientAddressFrom(null)` and `clientAddressFrom("")` return `null`.
  - `clientAddressFrom("1.2.3.4, not-an-ip")` returns `null`. Only the rightmost hop is trusted; never fall back leftwards.
  - IPv6 `"2001:db8::1"` passes through.
- [ ] **Step 2:** Run `npx vitest run lib/auth/client-address.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement both functions.
  - The pure one takes the last comma-separated entry, trims it, and validates it with `isIP`.
  - The server one wraps `headers()` in try/catch, as `requestContext` does today.
- [ ] **Step 4:** Point `requestContext` in `lib/audit/audit-logs.server.ts` at `clientAddress()`, so System Logs and the limiter agree. Run `npm test`. Expected: PASS. If an audit test pinned the leftmost behaviour, update it to the rightmost and say why in the commit.
- [ ] **Step 5: Commit**: `Trust only the ingress-appended client address (#372)`.

### Task 2: Limiter core and rules

**Files:**
- Create: `lib/auth/attempt-limit.ts`
- Test: `lib/auth/attempt-limit.test.ts`

**Interfaces:**
- Produces, from `lib/auth/attempt-limit.ts`:
  ```ts
  type Scope = "login-address" | "login-pair" | "login-username" | "forgot-address" | "forgot-email" | "reset-address";
  type LimitRule = { scope: Scope; value: string; max: number; windowSeconds: number; blocks: boolean };
  type Counter = { count: number; windowStartedAt: Date };
  interface AttemptStore {
    read(keys: string[]): Promise<Map<string, Counter>>;
    increment(key: string, windowSeconds: number, now: Date): Promise<Counter>;
    remove(key: string): Promise<void>;
  }
  type LimitDecision = { allowed: true } | { allowed: false; rule: LimitRule; retryAfterSeconds: number };
  function counterKey(rule: LimitRule): string; // sha256 hex of `${scope}:${value}`
  function createAttemptLimiter(store: AttemptStore, now?: () => Date): {
    check(rules: LimitRule[]): Promise<LimitDecision>;   // only rules with blocks: true can refuse
    record(rules: LimitRule[]): Promise<Map<Scope, number>>; // new count per scope
    clear(rule: LimitRule): Promise<void>;
  };
  const attemptRules: {
    login(input: { address: string | null; username: string }): { address: LimitRule; pair: LimitRule; username: LimitRule };
    forgot(input: { address: string | null; email: string }): { address: LimitRule; email: LimitRule };
    reset(input: { address: string | null }): { address: LimitRule };
  };
  function tooManyAttemptsMessage(retryAfterSeconds: number): string;
  function createMemoryAttemptStore(): AttemptStore; // used by tests here and in Tasks 4–6
  ```

- [ ] **Step 1: Write the failing tests.** Use `createMemoryAttemptStore()` and a mutable fake clock.
  - `check` stays allowed after 4 `record`s of the pair rule; after the 5th it returns `{ allowed: false, rule: pair, retryAfterSeconds: 900 }` (when no time has passed).
  - After advancing the clock by 900 s, `check` is allowed and the next `record` returns a count of 1 (Review Focus 4).
  - `retryAfterSeconds` is measured from `windowStartedAt`. After the 5th failure at t=0, at t=600 it is 300.
  - The `login-username` rule never refuses, even at a count of 60.
  - `clear(pair)` brings the pair count back to 0, and the address count is unchanged.
  - `attemptRules.login({ address: null, username: " alice " })` gives `address.value === "unknown"` and `pair.value === "unknown|ALICE"`, and has the same `counterKey` as `username: "ALICE"` (Review Focus 3).
  - `counterKey` output is 64 hex characters and doesn't contain the raw value.
  - Every rule's `max`, `windowSeconds` and `blocks` equal the Global Constraints table, in one table-driven test.
  - `tooManyAttemptsMessage(30)` returns `"Too many attempts. Try again in 1 minute."`; `tooManyAttemptsMessage(900)` returns `"Too many attempts. Try again in 15 minutes."`.
- [ ] **Step 2:** Run `npx vitest run lib/auth/attempt-limit.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. `check` refuses when a blocking rule's counter is live (`now < windowStartedAt + window`) and `count >= max`. When several rules refuse, return the one with the longest `retryAfterSeconds`. The memory store mirrors the SQL semantics in Task 3.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit**: `Attempt limiter core and rules (#372)`.

### Task 3: Postgres store, migration and cleanup

**Files:**
- Modify: `prisma/schema.prisma` (add the model after `UsernameSequence`)
- Create: `prisma/migrations/20261211000000_auth_attempt_counter/migration.sql`
- Create: `lib/auth/attempt-limit.server.ts`
- Modify: `app/api/cron/anonymize-deleted-users/route.ts` and its `route.test.ts`
- Test: `lib/auth/attempt-limit.integration.test.ts`, which is `describe.skipIf(!process.env.SEED_TEST_DATABASE_URL)` like `actions/password-reset.integration.test.ts`

**Interfaces:**
- Consumes: `AttemptStore`, `Counter` and `createAttemptLimiter` from Task 2.
- Produces, from `lib/auth/attempt-limit.server.ts` (starts with `import "server-only"`):
  - `prismaAttemptStore: AttemptStore`
  - `attemptLimiter`, which is `createAttemptLimiter(prismaAttemptStore)`
  - `deleteExpiredAttemptCounters(now?: Date): Promise<number>`

- [ ] **Step 1:** Add the model:
  ```prisma
  model AuthAttemptCounter {
    key             String   @id
    count           Int
    windowStartedAt DateTime @db.Timestamptz(3)
    @@index([windowStartedAt])
  }
  ```
  Write the migration SQL to match (lead with a comment line naming ticket #372, as the existing migrations do). Run `npx prisma generate`.
- [ ] **Step 2: Write the failing integration tests** against the disposable database:
  - Two `increment`s in the same window return 1 then 2.
  - An `increment` at exactly `windowStartedAt + window` returns 1, with a new `windowStartedAt`.
  - Ten concurrent `increment`s (`Promise.all`) return the counts 1 to 10, each exactly once.
  - `deleteExpiredAttemptCounters(now)` removes rows with `windowStartedAt <= now - 3600 s` and keeps newer ones.
  - The tests clean up their own keys.
- [ ] **Step 3:** Implement `increment` as a single statement, following `lib/username-sequence.ts`:
  ```sql
  INSERT INTO "AuthAttemptCounter" ("key", "count", "windowStartedAt")
  VALUES (${key}, 1, ${now})
  ON CONFLICT ("key") DO UPDATE SET
    "count" = CASE WHEN "AuthAttemptCounter"."windowStartedAt" <= ${windowFloor} THEN 1 ELSE "AuthAttemptCounter"."count" + 1 END,
    "windowStartedAt" = CASE WHEN "AuthAttemptCounter"."windowStartedAt" <= ${windowFloor} THEN ${now} ELSE "AuthAttemptCounter"."windowStartedAt" END
  RETURNING "count", "windowStartedAt"
  ```
  Here `windowFloor = now - windowSeconds`. `read` uses `findMany({ where: { key: { in } } })`, and `remove` uses `deleteMany`.
- [ ] **Step 4:** In the cron route, after `runAnonymization()`, call `deleteExpiredAttemptCounters()` and add `attemptCountersDeleted` to the JSON. A failed cleanup must not change the anonymization status code: catch it and leave the field out. Extend `route.test.ts` (mock the server module) for:
  - the field is present;
  - a cleanup throw still returns 200 when anonymization succeeded.
- [ ] **Step 5:** Run `npm test` (the integration test runs when `SEED_TEST_DATABASE_URL` is set). Expected: PASS.
- [ ] **Step 6: Commit**: `Store attempt counters in Postgres; clean up with the daily cron (#372)`.

### Task 4: Limit sign-in

**Files:**
- Modify: `actions/auth.ts` (`loginAction`, lines 54-118)
- Test: `actions/auth.test.ts`

**Interfaces:**
- Consumes:
  - `attemptLimiter` (Task 3);
  - `attemptRules` and `tooManyAttemptsMessage` (Task 2);
  - `clientAddress` (Task 1).
- In tests, mock:
  - `@/lib/auth/attempt-limit.server` with `{ attemptLimiter: createAttemptLimiter(memoryStore, () => clock) }`, reset in `beforeEach`;
  - `@/lib/auth/client-address.server` with a `vi.fn` address.

- [ ] **Step 1: Write the failing tests** in the `loginAction` describe:
  - After 5 wrong passwords from `203.0.113.9` for `ALICE`, the 6th attempt returns `{ error: "Too many attempts. Try again in 15 minutes." }`. `signInEmail` and `findUnique` are not called on the 6th attempt.
  - The same Username from another address is still tried (`signInEmail` is called).
  - 5 failures for an unknown Username are limited the same way, with the same message (no probing).
  - The refusal records `{ action: "auth.login", outcome: "FAILURE", detail: "Too many attempts" }`, and the serialized event contains neither the password nor `ALICE`'s password field.
  - The 6th attempt doesn't count. After advancing 900 s, the correct password signs in (Review Focus 5 and the spec's "legitimate sign-in afterwards").
  - A success after 4 failures clears the pair: 5 more failures are allowed before a refusal.
  - 20 failures across different Usernames from one address refuse the 21st.
  - The 50th failure for one Username across 50 addresses records `"Many failed sign-ins for this Username"` once. The 51st from a new address is still tried.
  - A `null` client address still limits, through the `"unknown"` bucket (Review Focus 2).
  - Existing `loginAction` tests still pass unchanged.
- [ ] **Step 2:** Run `npx vitest run actions/auth.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement. After schema parsing:
  - build `attemptRules.login`;
  - `check([address, pair])`; when refused, record the audit event and return the message;
  - on every `INVALID_CREDENTIALS` path after the check, `record([address, pair, username])`, and when the returned `login-username` count is 50, record the warning;
  - on success, `clear(pair)` before the redirects.
  A schema-invalid form is not counted.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit**: `Limit failed sign-ins per address and per address + Username (#372)`.

### Task 5: Limit forgot-password and reset-password

**Files:**
- Modify: `actions/auth.ts` (`forgotPasswordAction` around line 203, `resetPasswordAction` around line 258)
- Test: `actions/auth.test.ts`

**Interfaces:**
- Consumes: the same as Task 4.

- [ ] **Step 1: Write the failing tests**:
  - **forgot, address:** the 6th request in an hour from one address returns `{ error: "Too many attempts. Try again in 60 minutes." }`, records `auth.password_reset_request` / FAILURE / "Too many attempts", and doesn't call `requestPasswordReset`.
  - **forgot, Email:** the 4th request for one Email (from different addresses) returns the normal `message` reply, byte-identical to a success, with `error: null`. It doesn't call `requestPasswordReset`, and records FAILURE / "Too many attempts".
  - **forgot:** a schema-invalid Email is not counted.
  - **reset:** the 11th attempt from one address in 15 minutes returns the rate-limit message and doesn't call `getResetTokenUser` or `auth.resetPassword`. It records `auth.password_reset` / FAILURE / "Too many attempts", and the event contains no `token`.
  - **reset:** the missing-token early return is not counted.
- [ ] **Step 2:** Run `npx vitest run actions/auth.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement.
  - Forgot: check after schema parsing, then `record([address, email])` for every checked request.
  - Reset: check after the missing-token guard, then `record([address])`.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit**: `Limit password-reset requests and reset attempts (#372)`.

### Task 6: Close the direct `/api/auth` bypass

**Files:**
- Modify: `app/api/auth/[...path]/route.ts`
- Test: `app/api/auth/[...path]/route.test.ts` (create)

**Interfaces:**
- Produces: `BLOCKED_AUTH_PATHS = ["sign-in/email", "request-password-reset", "forget-password", "reset-password"]`.

- [ ] **Step 1:** Confirm with a grep that no app code calls these paths. Confirm in `node_modules/@neondatabase/auth/dist/next/server/index.mjs` that `auth.signIn.email`, `requestPasswordReset` and `resetPassword` call Neon's `baseUrl` directly, not this route. Note both findings in the commit body.
- [ ] **Step 2: Write the failing tests** (mock `@/lib/auth/server` with a handler spy):
  - POST with `params.path` equal to each blocked path answers 404, without calling the handler or `invalidatePortalReads`.
  - POST `sign-out` reaches the handler.
  - GET `get-session` reaches the handler.
  - A trailing slash or different case on a blocked path is still 404: compare `path.join("/").toLowerCase().replace(/\/+$/, "")`.
- [ ] **Step 3:** Run `npx vitest run "app/api/auth"`. Expected: FAIL. Then implement: `await context.params`, check the path, and return `new Response(null, { status: 404 })`. Run again. Expected: PASS.
- [ ] **Step 4: Commit**: `Refuse direct sign-in and reset posts to the auth proxy (#372)`.

### Task 7: Docs, PR and follow-up

**Files:**
- Modify: `GLOSSARY.md`, `docs/compliance/matrix.md:16`
- Add (already written, uncommitted): `docs/superpowers/specs/2026-12-08-auth-attempt-limit-design.md` and this plan

- [ ] **Step 1:** Add the term **Attempt limit** to `GLOSSARY.md`, near Forgot password: "The number of failed sign-ins or reset requests the Portal accepts from one address, or one address and Username, within a window before it refuses with 'Too many attempts'. It never locks a User for everyone." Under Avoid, list "lockout, locked user".
- [ ] **Step 2:** Set C-10 in `docs/compliance/matrix.md` to Done. Cite the limits and Ticket#372, and keep the note about the storefront limit in the other repo.
- [ ] **Step 3:** Run `npx next typegen && npx tsc --noEmit && npm test`. Expected: both pass, 0 type errors.
- [ ] **Step 4:** Commit the docs. Push `ticket-372-attempt-limit`. Open the PR with the `pr` skill; the body says `Closes #372` and ends with the Claude Code attribution line. Then run `gh pr merge <PR> --auto --squash` and stop when GitHub accepts it.
- [ ] **Step 5:** Open the verification ticket (`Ticket#<n>:` prefix per AGENTS.md, label `ready-for-human`) for checking production that:
  - 6 wrong passwords show the message;
  - System Logs show the real client address, not the ingress;
  - a POST to `/api/auth/sign-in/email` answers 404.
