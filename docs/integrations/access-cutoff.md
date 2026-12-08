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

## Administrators deactivating and reactivating by hand (ticket #356)

Administrators (Full access) get **Deactivate** and **Reactivate** on each row in User management, reusing the cut-off above with no second state. The UI word is Deactivated.

- **Deactivate** asks for a reason (`Suspended` or `Other`; HRMS's reasons stay HRMS-only), a required remark of up to 300 characters (letters, numbers and basic punctuation) and a cut-off of now or a future date and time in Manila time. A new cut-off replaces one that has not happened yet, including one HRMS set. Refused with a clear message: yourself, a Deleted User, someone already Deactivated, a past date, and the last working Administrator.
- **Reactivate** shows who deactivated the account, when, the reason and the remark. It clears the cut-off whether it has passed or not, so sign-in works again with the same password and Module access, and it works on one HRMS set. It is idempotent.
- Resend credentials and Restore are hidden for a Deactivated User. A CEO sees the state and the Deactivated tab but no control; the server actions refuse a CEO or any other role with 403 and the rules check Full access again (ADR-0006).
- **HRMS is told, not commanded** (ticket #357): each manual change saves one notice in the same statement as the change (table `AccessCutOffNotice`) and sends it in the background to `HRMS_ACCESS_NOTICE_WEBHOOK_URL`, authenticated like the Account request status pushes (`Authorization: Bearer <HRMS_SYSTEM_SECRET>`). Retries use the same backoff (capped at five minutes, no attempt limit) until a 2xx removes it; startup reloads pending notices; nothing polls. Several replicas may send the same notice, so HRMS must ignore a repeated `id`. The notice never changes the Employee's status, and the Administrator's own action does not repeat the in-app bell notice.
- Logs: both reuse the catalog's `user.access_cutoff_requested` (Deactivated, scheduled, replaced) and `user.access_cutoff_withdrawn` (Reactivated), with the Administrator as actor. The remark is in the log line only; it is not sent to HRMS or in any notice.
- Migration `20261208000000_user_manual_deactivation` is additive and nullable (`cutOffRemark`, `cutOffSetAt`) and widens the reason CHECK to add Suspended and Other. Apply it before deploying; it needs the owner's approval for the exact production command.

### The notice to HRMS

```json
{ "id": "7c1e…", "reference": "RQ-0007", "workEmail": "ben@brenraphaels.ph", "state": "deactivated",
  "cutOffAt": "2026-12-10T02:00:00.000Z", "reason": "Suspended", "actor": "Jude Nitram", "occurredAt": "2026-12-10T02:00:00.000Z" }
```

`state` is `deactivated` (cut off now), `scheduled` (a future `cutOffAt`, including a replaced cut-off) or `reactivated` (`cutOffAt` and `reason` are null). `reference` is the Account request reference when the User came from one, else null: HRMS then matches by `workEmail`, which is always sent. `actor` is the Administrator's name. The remark is never sent. The receiving endpoint at `HRMS_ACCESS_NOTICE_WEBHOOK_URL` belongs to the HRMS repository; until it exists, notices stay saved and keep retrying.

Migration `20261209000000_access_cutoff_notice` is additive (one new table). Apply it before deploying.
