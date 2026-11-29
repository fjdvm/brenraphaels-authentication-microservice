BEGIN;

-- The CREOMS Modules mirror its sidebar groups (owner's decision, 2026-11-29): Overview (Dashboard), Customer
-- Profiles, Orders, Products & Stocks, Payments, Fulfilment, Returns, Customer Support (Tickets) and Management.

-- Products & Stocks gets its own Module. Until now the Orders Module opened it, so everyone who holds Orders
-- (and every Role whose defaults include Orders) keeps the page.
INSERT INTO "Module" (id, "systemId", name)
SELECT 'creoms-products-stocks-' || md5(s.id), s.id, 'Products & Stocks'
FROM "System" s WHERE s.name = 'CRMS'
ON CONFLICT ("systemId", name) DO NOTHING;

INSERT INTO "AccessGrant" (id, "userId", "moduleId", "grantedAt", "grantedBy")
SELECT gen_random_uuid()::text, g."userId", ps.id, g."grantedAt", g."grantedBy"
FROM "AccessGrant" g
JOIN "Module" o ON o.id = g."moduleId" AND o.name = 'Orders'
JOIN "System" s ON s.id = o."systemId" AND s.name = 'CRMS'
JOIN "Module" ps ON ps."systemId" = s.id AND ps.name = 'Products & Stocks'
WHERE g."revokedAt" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "AccessGrant" x WHERE x."userId" = g."userId" AND x."moduleId" = ps.id);

INSERT INTO "AccessTemplate" (id, "roleId", "moduleId")
SELECT 'creoms-products-stocks-default-' || md5(t."roleId" || ':' || ps.id), t."roleId", ps.id
FROM "AccessTemplate" t
JOIN "Module" o ON o.id = t."moduleId" AND o.name = 'Orders'
JOIN "System" s ON s.id = o."systemId" AND s.name = 'CRMS'
JOIN "Module" ps ON ps."systemId" = s.id AND ps.name = 'Products & Stocks'
ON CONFLICT ("roleId", "moduleId") DO NOTHING;

-- Feedback, the Senior/PWD ID checks and the Ticket reports are now Manager-only areas inside Overview, Management
-- and Customer Support: CREOMS opens them to a Manager-level Role holding that Module and no longer checks these.
-- Retired, not deleted, so grant history stays; nothing can select or authorize them again.
UPDATE "Module" m SET "retiredAt" = CURRENT_TIMESTAMP
FROM "System" s WHERE m."systemId" = s.id AND s.name = 'CRMS'
  AND m.name IN ('Senior/PWD', 'Feedback', 'Reports') AND m."retiredAt" IS NULL;

UPDATE "AccessGrant" g SET "revokedAt" = CURRENT_TIMESTAMP
FROM "Module" m JOIN "System" s ON s.id = m."systemId"
WHERE g."moduleId" = m.id AND s.name = 'CRMS' AND m.name IN ('Senior/PWD', 'Feedback', 'Reports') AND g."revokedAt" IS NULL;

DELETE FROM "AccessTemplate" t USING "Module" m JOIN "System" s ON s.id = m."systemId"
WHERE t."moduleId" = m.id AND s.name = 'CRMS' AND m.name IN ('Senior/PWD', 'Feedback', 'Reports');

UPDATE "System" SET description = 'Customer profiles, orders, products and stocks, support tickets and conversations, and approvals.'
WHERE name = 'CRMS';

COMMIT;
