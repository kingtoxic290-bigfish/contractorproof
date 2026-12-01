-- CreateEnum
CREATE TYPE "OperationalJobRunStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED', 'SKIPPED');

-- CreateTable
CREATE TABLE "OperationalJobRun" (
    "id" TEXT NOT NULL,
    "jobKey" TEXT NOT NULL,
    "trigger" TEXT NOT NULL DEFAULT 'scheduler',
    "status" "OperationalJobRunStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "leaseOwner" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "dedupeKey" TEXT,
    "summary" JSONB,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OperationalJobRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OperationalJobRun_jobKey_startedAt_idx" ON "OperationalJobRun"("jobKey", "startedAt");
CREATE INDEX "OperationalJobRun_jobKey_status_idx" ON "OperationalJobRun"("jobKey", "status");
CREATE INDEX "OperationalJobRun_status_leaseExpiresAt_idx" ON "OperationalJobRun"("status", "leaseExpiresAt");
CREATE UNIQUE INDEX "OperationalJobRun_jobKey_dedupeKey_key" ON "OperationalJobRun"("jobKey", "dedupeKey");

-- Additive payment/provider safeguards (non-destructive).
CREATE UNIQUE INDEX IF NOT EXISTS "PaymentAttempt_providerRef_key" ON "PaymentAttempt"("providerRef") WHERE "providerRef" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "PaymentReconciliation_provider_providerEventId_key" ON "PaymentReconciliation"("provider", "providerEventId");
CREATE INDEX IF NOT EXISTS "PaymentReconciliation_status_idx" ON "PaymentReconciliation"("status");
CREATE INDEX IF NOT EXISTS "PaymentTransaction_state_idx" ON "PaymentTransaction"("state");
