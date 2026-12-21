# Design: Attempt limit for sign-in and password reset (Ticket#372)

## Context
The compliance matrix (`docs/compliance/matrix.md:16`, C-10) marks "Limit sign-in and password-reset guessing" as a **Gap**. Ticket #372 asks for:
- a limit per address and per account, with a clear message
- counts kept in shared storage, so restarts and both replicas agree (ACA runs 1–2 replicas, `scripts/deploy/render-container-app.py:60`)
- each refused attempt recorded as an Audit Event

Today nothing limits attempts:
- `loginAction`, `forgotPasswordAction` and `resetPasswordAction` in `actions/auth.ts` call Neon Auth with nothing in front of them.
- `app/api/auth/[...path]/route.ts` passes every POST straight to Neon Auth, so sign-in can skip `loginAction`.
- There is no Redis.

**Decided by the user:** limit per address and per address + Username pair. A Username is never locked for everyone, so nobody can lock a real User out by guessing their Username.

## Approaches
- **Chosen: fixed-window counters in Postgres (Prisma).** They are shared across replicas, survive restarts and need no new infrastructure.
- **In-memory counters:** rejected, because each replica would keep its own count.
- **Redis:** rejected; it is new infrastructure for one table's worth of data.
- **Rely on Neon Auth's own limits:** rejected; they can't be seen or configured from this repo.

## Design

### Storage
New Prisma model `AuthAttemptCounter`: `key` (text, PK), `count` (int), `windowStartedAt` (timestamptz).
- **Key:** `sha256(scope + ":" + value)`. No raw IP, Username or Email is stored.
- **Increment:** one atomic `INSERT … ON CONFLICT (key) DO UPDATE` that resets `count` to 1 when the window has passed, otherwise increments, and returns the count.
- **Cleanup:** an existing `app/api/cron` job deletes expired rows. If no job fits, rows are deleted opportunistically on write.

### Module `lib/auth/attempt-limit.ts`
Testable with an injected clock and store:
- `attempt(rules)` counts the attempt against every rule first, then refuses when a blocking rule's count passes its `max`. Counting first means simultaneous attempts can't all slip under the limit. (The first draft checked and then counted; the final review found that gap.)
- `release(rules)` gives an attempt back. A successful sign-in releases the address and Username counts.
- `clear(rule)` resets a count. A successful sign-in clears the pair counter.
- `clientAddress()` returns the address the request came from.
  - It replaces the leftmost-`x-forwarded-for` logic in `lib/audit/audit-logs.server.ts`, because the leftmost entry is client-supplied.
  - It uses the hop that ACA ingress appends (expected: the rightmost entry; to be confirmed).
  - The audit helper uses the same function, so the address in System Logs matches the address the limit counts.

### Limits
Claude proposed these numbers. The user approved the plan that contained them on 2026-12-08 without changing them.

| Flow | Scope | Limit | What counts |
|---|---|---|---|
| Sign-in | address | 20 failures / 15 min | failures |
| Sign-in | address + submitted Username (upper-cased, whether or not it exists) | 5 failures / 15 min | failures; a success clears it |
| Sign-in | Username, any address | 50 failures / 1 h | **not blocked**; one `auth.login` FAILURE Audit Event "Many failed sign-ins for this Username" per window |
| Forgot password | address | 5 requests / 1 h | every request |
| Forgot password | Email | 3 requests / 1 h | every request; refused with the wait since 2026-12-21 (was silent) |
| Reset password (token) | address | 10 attempts / 15 min | every attempt |

### Behaviour
- **Counting and the decision happen before** the Prisma lookup and the Neon call.
- **Message:** "Too many attempts. Try again in N minutes." It is the same whether or not the Username or Email exists.
- **Audit:** each refused attempt records an Audit Event with `outcome: "FAILURE"` and detail "Too many attempts", on the flow's existing action (`auth.login`, `auth.password_reset_request`, `auth.password_reset`). It never carries a password or token.

### Change, 2026-12-21 (owner's decision)
- **Forgot password says when no account uses the Email.** An unknown or Deleted Email gets "No account uses this email. Check it or contact your administrator."; a Disabled User gets "This account is not active. Contact your administrator." Neither gets an email. A provider failure says "We couldn't send the reset link. Try again." The attempt limits above cap how many Emails one address can test (5 an hour).
- **Every refusal shows the wait.** The per-Email limit is no longer silent. Each refusal returns `retryAfterSeconds`, and the Login and Forgot password forms disable their button with a live "Try again in m:ss" countdown until it ends.

### Close the bypass
In `app/api/auth/[...path]/route.ts`, POST answers 404 for the sign-in, password-reset-request and reset-password paths. GET (session) and other POSTs are unchanged.

To confirm while building:
- no app code calls those paths;
- `auth.signIn.email` on the server talks to Neon directly, not through this route.

## Left to the builder
- the exact better-auth paths to block
- which cron job does the cleanup
- the ACA forwarded-address hop
- the glossary wording for "Attempt limit" ("locked user" stays under Avoid)

C-10 in `docs/compliance/matrix.md` is set to Done when the PR merges.
