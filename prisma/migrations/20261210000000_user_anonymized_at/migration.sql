-- Marks a Deleted User whose personal data has been replaced (ticket #346). Additive: one nullable column.
ALTER TABLE "User" ADD COLUMN "anonymizedAt" TIMESTAMP(3);
