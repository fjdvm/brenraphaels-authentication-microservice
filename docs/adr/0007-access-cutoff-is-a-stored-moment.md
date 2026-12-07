# Access cut-off is a stored moment checked at validation time

Status: accepted. Recorded by [Ticket#352](https://github.com/fjdvm/brenraphaels-authentication-microservice/issues/352) under [Spec#343](https://github.com/fjdvm/brenraphaels-authentication-microservice/issues/343).

## Context

HRMS must cut a leaver's access at the end of their last working day, Manila time, and at once for Terminated and AWOL. The Systems validate each protected request against the Portal ([ADR-0001](0001-central-session-authority.md)), and no app polls ([ADR-0005](0005-no-polling-anywhere.md)).

## Decision

A cut-off is a nullable moment on the User. A User is a Disabled User when the moment is set and not after now, and every check that already refuses a Deleted User refuses them too, with the same message.

We do not run a job that flips access when the moment arrives, and we do not delete sessions or handoff handles when a cut-off is set.

## Consequences

- A scheduled cut-off applies exactly at its moment even if HRMS, a job runner or a Portal worker is down; nothing has to be delivered to the Systems.
- Withdrawing a cut-off is one write and restores access at once, because nothing was torn down: sessions, handles and AccessGrants are untouched.
- Every sign-in and Module check reads one more column on a row it already reads. Anything new that decides whether a User may proceed must use `isRefused` in `lib/access-cutoff/rule.ts`, not `isDeleted` alone.
- HRMS records whether the Portal confirmed each cut-off and retries unconfirmed ones; that retry is delivery, never data polling.
