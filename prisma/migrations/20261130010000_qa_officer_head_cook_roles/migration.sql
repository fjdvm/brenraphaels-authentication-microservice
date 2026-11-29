-- Add the QA Officer and Head Cook Roles. No access template: the Admin ticks their Modules each time.
INSERT INTO "Role" ("id", "name", "isAdministrator")
VALUES (gen_random_uuid()::text, 'QA Officer', false), (gen_random_uuid()::text, 'Head Cook', false)
ON CONFLICT ("name") DO NOTHING;
