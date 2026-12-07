# HRMS access cut-off (hrms#673; auth tickets #351, #352)

HRMS cuts a leaver's access through two endpoints. Both require `Authorization: Basic base64(HRMS:<registered system secret>)`; other Systems get `401 { error: "invalid_client" }`. Responses are `no-store`.

The cut-off is a **stored moment** on the User (`cutOffAt`, with `cutOffReason` and `cutOffRequestedBy`). A User is a Disabled User when it is set and not after now. Sign-in, handoff code exchange, every central session and Module check, and the Accessible Systems list refuse them with the same message as a Deleted User. Nothing is pushed to the Systems and no job runs, so a cut-off that has passed keeps applying even if HRMS is down ([ADR-0007](../adr/0007-access-cutoff-is-a-stored-moment.md)). Username, Email, password and AccessGrants are never touched.

## Find the User

Both bodies identify the User by `reference` (an Account request reference, optional) first and `workEmail` (required, case-insensitive) second.

## Set or replace: `POST /api/integrations/users/cut-off`

```json
{ "reference": "RQ-0007", "workEmail": "ada@brenraphaels.ph", "reason": "Resigned", "requestedBy": { "name": "HR Manager" }, "cutOffAt": "2026-12-31T15:59:59+00:00" }
```

- `reason` is `Resigned`, `Terminated` or `AWOL`. `cutOffAt` is an ISO instant with an offset, such as the end of a last working day in Manila time. Omit it to cut access now. A moment in the past counts as now.
- A later call for a still-future cut-off **replaces** it. A User already disabled is left as is.
- `200 { status: "disabled" | "scheduled", cutOffAt }`; a Deleted User is `200 { status: "deleted" }` with no change.
- The last working Administrator (not Deleted, not already cut off) is refused: `409 { error: "last-administrator" }`, logged as a failure.
- Unknown User `404 { error: "not-found" }`; invalid body `400 { error: "invalid-request" }`; database unavailable `503 { error: "temporarily_unavailable" }`.

## Withdraw: `POST /api/integrations/users/cut-off/withdraw`

```json
{ "reference": "RQ-0007", "workEmail": "ada@brenraphaels.ph" }
```

- Clears the cut-off, which re-enables a User it had disabled. Safe to repeat: with no cut-off the answer is `200 { status: "active" }` and nothing is logged. A Deleted User is `200 { status: "deleted" }`.

## Logs and notices

Set, replace and withdraw are Audit Events (`user.access_cutoff_requested`, `user.access_cutoff_withdrawn`, Source Authentication) with HRMS as the Actor. They carry the reason or the word "scheduled" only, never a name or email. Administrators get the Portal's best-effort bell notice when HRMS disables or schedules a User, with no email; a notification outage never fails the call.

## Migration

`20261206000000_user_access_cutoff` is additive and nullable. Apply it before deploying code that reads `cutOffAt`.

## Administrators lifting a cut-off by hand

For a User HRMS cannot reach, an Administrator (Full access) can lift a disable or a scheduled cut-off from User management or the User's access dialog. It confirms first, clears the stored moment (nothing else about the User changes) and logs `user.access_cutoff_lifted` with the Administrator as actor. A CEO sees the Disabled badge, the reason and the "Access ends" line (Manila time) but no control; the server action refuses them with 403 (ADR-0006) and the lift itself re-checks Full access. Resend credentials and Restore are hidden while a User is Disabled.
