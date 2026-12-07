# Anonymize deleted Users (ticket #346, hrms#628)

A daily job replaces the personal data of every User who has been **Deleted** for the retention period (default **365 days**). A User who is only Disabled, or who was restored, is never touched.

## What changes

For each due User, in one database statement:

- Name becomes `Deleted User`, Username `deleted-<id>` and Email `deleted-<id>@anonymized.invalid`. They are built from the id alone, so they hold no personal data. The row stays, so the placeholder Email and Username stay taken and are never issued to anyone else.
- The Neon Auth identity gets the same placeholder name and Email, and its password, sessions and pending reset tokens are deleted.
- Pending notices for HRMS about that User are deleted (they carry the work email) and the Deactivate remark is cleared.
- `anonymizedAt` is set, so a repeat run skips the User. Role, AccessGrants, the audit history and the cut-off moment are kept.

## What does not change

- Audit Events kept in audit-logs keep the name they carried when written. They are anonymized and deleted by audit-logs' own retention job (audit-logs #74).
- Account requests keep what the requester typed. Their own retention is not part of this job.

## Running it

`GET /api/cron/anonymize-deleted-users` with `Authorization: Bearer <CRON_SECRET>`. `.github/workflows/anonymize-deleted-users.yml` calls it daily and can be run by hand. A wrong or missing secret gets `401` and changes nothing.

- `200 { due, anonymized, failed }`. At most 500 Users are handled per run; the rest wait for the next day.
- `500` with the same body when one or more Users failed. The others are still anonymized, and the failed ones are retried the next day.
- `503` when the job cannot reach the database.
- Each run records one `users.anonymized` Audit Event (source Portal, actor "Anonymize deleted Users") with counts only.

## Configuration

- `CRON_SECRET`: the same shared secret the storefront uses. Add it as a GitHub secret on this repository and as a Container App secret.
- `USER_ANONYMIZE_AFTER_DAYS` (optional): positive whole days. Anything else falls back to 365.

The request goes through `proxy.ts` without a session, like the other machine routes, so the Bearer secret is the only gate.
