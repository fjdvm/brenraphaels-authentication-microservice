-- Outbox for notices to HRMS about manual Deactivate and Reactivate (ticket #357). Additive: a new table, nothing existing is touched.
-- A row is saved in the same statement as the change and removed once HRMS acknowledges it. The remark is never stored here.
CREATE TABLE "AccessCutOffNotice" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AccessCutOffNotice_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AccessCutOffNotice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "AccessCutOffNotice_createdAt_idx" ON "AccessCutOffNotice"("createdAt");
