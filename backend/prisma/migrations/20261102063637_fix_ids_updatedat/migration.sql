-- Restore fields added by earlier task migrations; their deletion here was a schema regression.
ALTER TABLE "DisputeHold"
  ADD COLUMN IF NOT EXISTS "disputeId" TEXT;

CREATE INDEX IF NOT EXISTS "DisputeHold_disputeId_idx"
  ON "DisputeHold"("disputeId");

ALTER TABLE "JournalEntry"
  ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "JournalEntry_idempotencyKey_key"
  ON "JournalEntry"("idempotencyKey");

ALTER TABLE "PaymentReconciliation"
  ADD COLUMN IF NOT EXISTS "claimExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "claimToken" TEXT,
  ADD COLUMN IF NOT EXISTS "lastError" TEXT,
  ADD COLUMN IF NOT EXISTS "leaseExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "nextRetryAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "processedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "processingAttempts" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS "PaymentReconciliation_status_nextRetryAt_idx"
  ON "PaymentReconciliation"("status", "nextRetryAt");
