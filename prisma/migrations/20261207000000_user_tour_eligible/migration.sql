-- Tour-eligible mark (ticket #349, spec #348). True once, when a User is created; never changed afterwards.
-- Additive: every existing User gets false (the column default) and nothing is backfilled.
ALTER TABLE "User" ADD COLUMN "tourEligible" BOOLEAN NOT NULL DEFAULT false;
