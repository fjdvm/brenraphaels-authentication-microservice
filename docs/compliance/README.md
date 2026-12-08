# Compliance matrix

**As of 7 December 2026.** Built from what the code and configuration of each repository do on that date (spec #350, ticket #358).

**This is not legal advice.** It is an engineering record of which control answers which obligation, and where the proof is. Wherever a legal reading is needed, the row says "to confirm with counsel". The owner has a Data Protection Officer or counsel review both this matrix and the starting obligations (ticket #360); until then no row is a legal conclusion.

## What is here

| File | What it holds |
| --- | --- |
| [matrix.md](matrix.md) | One row per obligation: the control, the system and repository, the evidence, the status, the owner, the date last checked and, for Partial and Gap rows, the ticket |
| [processors.md](processors.md) | The third parties that handle personal data and what each receives |
| [leak-runbook.md](leak-runbook.md) | What to do in the first days after a suspected data leak: roles, the 72-hour clock, containment, evidence, notices |
| [leak-drill.md](leak-drill.md) | One-page checklist to rehearse the first hour and the notices, with a place to record failures |

## Systems covered

The Portal, HRMS, Careers and the e-commerce app, audit-logs, file-storage and notifications. Their repositories were read for this matrix: code, ADRs, tests and configuration. No production data was read and no secret was copied.

**Not covered:** CREOMS, IMS and POS. Their repositories are not part of this work, so no row speaks for them.

## Statuses

- **Met**: the control exists and does what the row says today, and the evidence shows it.
- **Partial**: part of the control exists, or it exists but is not live or not complete. The row links a ticket.
- **Gap**: no control exists yet. The row links a ticket.

A control that is only specified, or a ticket that merely exists, is not evidence: it makes the row Partial or Gap at best.

## Keeping it honest

- Rows link to evidence in the owning repository (code path, ADR, test or document). Nothing is copied from those repositories.
- Every Partial or Gap row links to a ticket in the repository that owns the control. The ticket that builds a control updates its own row.
- The owner holds every row until it is assigned to someone else. Each row carries the date it was last checked.
- `lib/compliance/matrix.test.ts` runs with the unit tests. It fails on a missing field, a status other than Met, Partial or Gap, a Partial or Gap row without a ticket link, a relative link that does not resolve, or anything that looks like a secret, an email address or a phone number. It does not judge whether a status is right, and it checks links to other repositories for format only.
- No personal data, secret, email address, phone number or contact detail belongs in these documents. Contacts live in the secret store and the owner's records.
