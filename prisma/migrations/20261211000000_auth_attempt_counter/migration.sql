-- Attempt limit counters for sign-in and password reset (ticket #372). Additive: a new table, nothing existing is touched.
-- The key is a SHA-256 hash, so no address, Username or Email is stored. Rows past their window are deleted by the daily cron.
CREATE TABLE "AuthAttemptCounter" (
  "key" TEXT NOT NULL,
  "count" INTEGER NOT NULL,
  "windowStartedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "AuthAttemptCounter_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "AuthAttemptCounter_windowStartedAt_idx" ON "AuthAttemptCounter"("windowStartedAt");
