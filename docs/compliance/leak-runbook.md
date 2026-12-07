# Data-leak runbook

**Not legal advice.** An engineering runbook for the first days after a suspected leak of personal data. Counsel or the Data Protection Officer confirms the legal duties and deadlines (ticket [#360](https://github.com/fjdvm/brenraphaels-authentication-microservice/issues/360)). It describes only controls that exist on 7 December 2026. A step the code cannot do yet says "not available yet" and links its ticket. Covers the Portal, HRMS, Careers, the e-commerce app, audit-logs, file-storage and notifications; CREOMS, IMS and POS are not covered. Rehearse it with the [drill checklist](leak-drill.md). Contacts live in the secret store, never here.

## Roles

Fill these in the drill, in the secret store, never in this file.

| Role | Does | Held by |
| --- | --- | --- |
| Decider | Declares a leak, decides to take a service offline, approves every notice | the owner, until assigned |
| Contain lead | Cuts access, rotates secrets, takes services offline | named in the secret store |
| Evidence lead | Exports Audit Events and logs and works out what was accessed | named in the secret store |
| Commission writer | Writes and sends the report to the National Privacy Commission | named in the secret store |
| People writer | Writes and sends the notice to affected people | named in the secret store |

## The 72-hour clock

The clock starts when the company **knows** or has reasonable belief that a leak happened, not when it is confirmed (to confirm with counsel). Write the start time at once and keep it.

| Check | By | Done when |
| --- | --- | --- |
| Roles filled, clock start written down | hour 1 | the Decider has declared the leak |
| Triage answered | hour 4 | the three triage answers are written down |
| Containment under way | hour 8 | every system that leaked is cut off or watched |
| Evidence exported | hour 24 | the export is stored and its date written down |
| Notice drafts ready, Decider approved | hour 48 | both templates are filled in |
| Report to the Commission sent | hour 72 | sent, with the time recorded |

## Triage

1. Is personal data involved? Read the evidence below before ruling it out.
2. How many people, and which kinds: Customers, Staff, Applicants, Users.
3. Which systems: use [processors.md](processors.md) and [matrix.md](matrix.md) to see where each kind is kept.

Write the answers with the time. Say "not known yet" rather than guess; update it when it is known.

## Containment

| Step | How | Status |
| --- | --- | --- |
| Cut one User's access | Deactivate in the Portal (now or at a set moment); a stored cut-off refuses sign-in and every central check ([access cut-off](../integrations/access-cutoff.md), [ADR-0007](../adr/0007-access-cutoff-is-a-stored-moment.md)) | Available |
| Remove one User's access to one Module | Revoke the AccessGrant; the next protected request is refused ([ADR-0001](../adr/0001-central-session-authority.md)) | Available |
| Sign one User out everywhere | Not available yet: [Portal #373](https://github.com/fjdvm/brenraphaels-authentication-microservice/issues/373) | Not available yet |
| End every session at once | Not available yet: [Portal #373](https://github.com/fjdvm/brenraphaels-authentication-microservice/issues/373). Until then, deactivating each User is the only way | Not available yet |
| Rotate the Azure and integration secrets | Change the secret in the Container App settings and restart the revision, owner only; the audit-logs key has [`npm run key -- rotate`](https://github.com/fjdvm/brenraphaels-audit-logs/blob/main/docs/api.md) | Available |
| Rotate file-storage's shared secret | Change `GATEWAY_SECRET` ([configuration](https://github.com/fjdvm/brenraphaels-file-storage/blob/main/docs/configuration.md)); this stops every calling System at once | Available |
| Block one calling System in file-storage | Not available yet: [file-storage #49](https://github.com/fjdvm/brenraphaels-file-storage/issues/49) | Not available yet |
| Take a service offline | Scale the Container App to zero replicas, owner only ([Azure deploy](https://github.com/fjdvm/brenraphaels-audit-logs/blob/main/docs/deploy/azure.md)) | Available |

Record each step with its time. Do not delete data to "clean up": it destroys evidence and the Audit Events are append-only.

## Evidence

- **Audit Events:** read them with a `read:admin` key ([API](https://github.com/fjdvm/brenraphaels-audit-logs/blob/main/docs/api.md)). Look for sign-ins, failed sign-ins, Customer, Employee and Applicant changes and access-cut-off Actions in the window.
- **Portal logs:** an Administrator exports the system logs from the Portal ([export](../../lib/audit/audit-logs.ts)).
- **Retention holds:** place a legal hold on the affected Applicants and Employees before any erasure runs ([HRMS holds](https://github.com/fjdvm/hrms/blob/main/lib/retention/holds.ts)).
- **Provider side:** ask the processors listed in [processors.md](processors.md) for their own logs.

Store exports where only the Evidence lead can read them. Events never hold passwords, tokens, contact details or message text, so what was *seen* is worked out from which records the Action touched, not from the event.

## Notification

- Report to the National Privacy Commission, from the template below, within the 72-hour clock when the Decider and counsel agree it is required.
- Notice to affected people, from the template below, in plain language, sent by the People writer.
- Send the notice through the normal channels (email or an in-app notice) and never include a password, token or ID number.
- Keep a copy of what was sent and when with the evidence.

### Template: report to the Commission

- Date and time we learned of it: ______
- Date and time of the leak, if known: ______
- What happened, in plain words: ______
- Kinds of personal data involved: ______
- Approximate number of people affected, by kind: ______
- Systems involved: ______
- What we have done so far to contain it: ______
- What we are doing next, and by when: ______
- Contact for the Commission (from the secret store): ______

### Template: notice to affected people

- What happened, in plain words: ______
- What information of yours was involved: ______
- What we have done about it: ______
- What you can do to protect yourself: ______
- Who to ask, and how (from the secret store): ______

## Recovery and review

1. Restore service only after the cause is closed and the Decider agrees.
2. Re-enable cut-off Users only through the Withdraw control and only if they were cut off by mistake.
3. Within a week hold a review: timeline, what worked, what did not.
4. Every step that failed, or that the code cannot do yet, becomes a ticket; update the matrix row [C-21](matrix.md) and this runbook as each one closes.
