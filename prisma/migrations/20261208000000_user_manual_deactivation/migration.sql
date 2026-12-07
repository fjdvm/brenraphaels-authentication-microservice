-- Manual Deactivate / Reactivate (ticket #356). Additive and nullable: nothing is rewritten, and Username, Email, password and AccessGrants are untouched.
-- The remark is kept for manual actions only; cutOffSetAt says when the cut-off was recorded, for the Reactivate dialog.
ALTER TABLE "User"
  ADD COLUMN "cutOffRemark" VARCHAR(300),
  ADD COLUMN "cutOffSetAt" TIMESTAMP(3);
-- Administrators add Suspended and Other beside HRMS's Resigned, Terminated and AWOL.
ALTER TABLE "User" DROP CONSTRAINT "User_cutOffReason_check";
ALTER TABLE "User" ADD CONSTRAINT "User_cutOffReason_check" CHECK ("cutOffReason" IS NULL OR "cutOffReason" IN ('Resigned', 'Terminated', 'AWOL', 'Suspended', 'Other'));
