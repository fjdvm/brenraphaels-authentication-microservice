-- The Management grants 20261129000000 gave existing Admins were a system grant, not the Admin granting
-- themselves: clear grantedBy on exactly the rows that migration inserted (same User as granter, made while it ran).
UPDATE "AccessGrant" g SET "grantedBy" = NULL
FROM "Module" m, "System" s, "_prisma_migrations" pm
WHERE g."moduleId" = m.id AND m."systemId" = s.id AND s.name = 'CRMS' AND m.name = 'Management'
  AND g."grantedBy" = g."userId"
  AND pm.migration_name = '20261129000000_creoms_modules_admin_management'
  AND g."grantedAt" BETWEEN pm.started_at - interval '1 minute' AND COALESCE(pm.finished_at, now());
