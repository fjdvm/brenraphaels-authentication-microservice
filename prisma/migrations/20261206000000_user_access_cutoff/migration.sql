-- HRMS access cut-off (ticket #351). A User is a Disabled User when cutOffAt is set and not after now.
-- Additive and nullable: nothing is rewritten, and Username, Email, password and AccessGrants are untouched.
ALTER TABLE "User"
  ADD COLUMN "cutOffAt" TIMESTAMP(3),
  ADD COLUMN "cutOffReason" TEXT,
  ADD COLUMN "cutOffRequestedBy" TEXT;
ALTER TABLE "User" ADD CONSTRAINT "User_cutOffReason_check" CHECK ("cutOffReason" IS NULL OR "cutOffReason" IN ('Resigned', 'Terminated', 'AWOL'));
