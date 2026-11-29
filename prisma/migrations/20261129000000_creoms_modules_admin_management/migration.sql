BEGIN;

-- CREOMS never checked a Conversations Module: the Tickets Module (shown as Customer Support) covers
-- both pages. Retired, not deleted, so grant history stays; nothing can select or authorize it again.
UPDATE "Module" m SET "retiredAt" = CURRENT_TIMESTAMP
FROM "System" s WHERE m."systemId" = s.id AND s.name = 'CRMS'
  AND m.name = 'Conversations' AND m."retiredAt" IS NULL;

UPDATE "AccessGrant" g SET "revokedAt" = CURRENT_TIMESTAMP
FROM "Module" m JOIN "System" s ON s.id = m."systemId"
WHERE g."moduleId" = m.id AND s.name = 'CRMS' AND m.name = 'Conversations' AND g."revokedAt" IS NULL;

DELETE FROM "AccessTemplate" t USING "Module" m JOIN "System" s ON s.id = m."systemId"
WHERE t."moduleId" = m.id AND s.name = 'CRMS' AND m.name = 'Conversations';

-- Admin acts as a Manager in CREOMS, and General Manager and VP are Manager-level (2026-11-29).
-- Role templates are defaults for the Admin's editable checkboxes, never authority or grants.
INSERT INTO "AccessTemplate" (id, "roleId", "moduleId")
SELECT 'creoms-manager-level-default-' || md5(r.id || ':' || m.id), r.id, m.id
FROM "Role" r CROSS JOIN "Module" m JOIN "System" s ON s.id = m."systemId"
WHERE s.name = 'CRMS' AND m."retiredAt" IS NULL AND (
  (m.name = 'Management' AND r.name IN ('Admin', 'Super Admin', 'General Manager', 'VP', 'Vice President')) OR
  r.name IN ('VP', 'Vice President')
)
ON CONFLICT ("roleId", "moduleId") DO NOTHING;

-- The owner's decision: every existing Admin gets Management now. A User who ever held it (even
-- revoked) is left alone, so a deliberate removal is never undone.
INSERT INTO "AccessGrant" (id, "userId", "moduleId", "grantedBy")
SELECT gen_random_uuid()::text, u.id, m.id, u.id
FROM "User" u
JOIN "Role" r ON r.id = u."roleId"
JOIN "System" s ON s.name = 'CRMS'
JOIN "Module" m ON m."systemId" = s.id AND m.name = 'Management' AND m."retiredAt" IS NULL
WHERE r.name IN ('Admin', 'Super Admin') AND u."isDeleted" = false
  AND NOT EXISTS (SELECT 1 FROM "AccessGrant" g WHERE g."userId" = u.id AND g."moduleId" = m.id)
ON CONFLICT DO NOTHING;

UPDATE "System" SET description = 'Customer profiles, orders, support tickets and conversations, and feedback.'
WHERE name = 'CRMS';

COMMIT;
