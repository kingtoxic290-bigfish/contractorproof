-- Final account & financial closeout (additive)

DO $$ BEGIN CREATE TYPE "FinalAccountStatus" AS ENUM ('DRAFT','SUBMITTED','CLARIFICATION_REQUESTED','CORRECTION_REQUESTED','RESUBMITTED','AGREED','DISPUTED','REJECTED','WITHDRAWN'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "FinalAccountItemType" AS ENUM ('ADJUSTMENT','DEDUCTION_CLAIM','RETENTION_NOTE','DISPUTED_ITEM','UNRESOLVED_MATTER','NOTE'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'FINAL_ACCOUNT_SUBMITTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'FINAL_ACCOUNT_CLARIFICATION_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'FINAL_ACCOUNT_DISPUTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'FINAL_ACCOUNT_AGREED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'FINAL_ACCOUNT_REJECTED';

CREATE TABLE IF NOT EXISTS "FinalAccount" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "status" "FinalAccountStatus" NOT NULL DEFAULT 'DRAFT',
  "version" INTEGER NOT NULL DEFAULT 1,
  "currency" TEXT NOT NULL DEFAULT 'TZS',
  "proposedFinalAmountMinor" INTEGER,
  "agreedFinalAmountMinor" INTEGER,
  "disputedAmountMinor" INTEGER,
  "reconciliationDifferenceMinor" INTEGER,
  "contractorNarrative" TEXT,
  "clientDecisionReason" TEXT,
  "clarificationRequest" TEXT,
  "submittedAt" TIMESTAMP(3),
  "submittedById" TEXT,
  "decidedAt" TIMESTAMP(3),
  "decidedById" TEXT,
  "agreedAt" TIMESTAMP(3),
  "disputedAt" TIMESTAMP(3),
  "rejectedAt" TIMESTAMP(3),
  "withdrawnAt" TIMESTAMP(3),
  "submittedSnapshot" JSONB,
  "currentComputation" JSONB,
  "sourceSummary" JSONB,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FinalAccount_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "FinalAccountItem" (
  "id" TEXT NOT NULL,
  "finalAccountId" TEXT NOT NULL,
  "type" "FinalAccountItemType" NOT NULL DEFAULT 'NOTE',
  "title" TEXT NOT NULL,
  "description" TEXT,
  "contractualBasis" TEXT,
  "amountMinor" INTEGER,
  "disputedAmountMinor" INTEGER,
  "status" TEXT NOT NULL DEFAULT 'PROPOSED',
  "sourceType" TEXT,
  "sourceId" TEXT,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FinalAccountItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "FinalAccountEvidence" (
  "id" TEXT NOT NULL,
  "finalAccountId" TEXT NOT NULL,
  "evidenceId" TEXT,
  "fileName" TEXT,
  "caption" TEXT,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinalAccountEvidence_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "FinalAccountHistory" (
  "id" TEXT NOT NULL,
  "finalAccountId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "fromStatus" TEXT,
  "toStatus" TEXT,
  "reason" TEXT,
  "version" INTEGER,
  "snapshot" JSONB,
  "details" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinalAccountHistory_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "FinalAccount_projectId_reference_key" ON "FinalAccount"("projectId", "reference");
CREATE INDEX IF NOT EXISTS "FinalAccount_projectId_status_idx" ON "FinalAccount"("projectId", "status");
CREATE INDEX IF NOT EXISTS "FinalAccount_createdById_idx" ON "FinalAccount"("createdById");
CREATE INDEX IF NOT EXISTS "FinalAccountItem_finalAccountId_idx" ON "FinalAccountItem"("finalAccountId");
CREATE INDEX IF NOT EXISTS "FinalAccountEvidence_finalAccountId_idx" ON "FinalAccountEvidence"("finalAccountId");
CREATE INDEX IF NOT EXISTS "FinalAccountEvidence_evidenceId_idx" ON "FinalAccountEvidence"("evidenceId");
CREATE INDEX IF NOT EXISTS "FinalAccountHistory_finalAccountId_createdAt_idx" ON "FinalAccountHistory"("finalAccountId", "createdAt");
CREATE INDEX IF NOT EXISTS "FinalAccountHistory_projectId_idx" ON "FinalAccountHistory"("projectId");

DO $$ BEGIN ALTER TABLE "FinalAccount" ADD CONSTRAINT "FinalAccount_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "FinalAccount" ADD CONSTRAINT "FinalAccount_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "FinalAccount" ADD CONSTRAINT "FinalAccount_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "FinalAccountItem" ADD CONSTRAINT "FinalAccountItem_finalAccountId_fkey" FOREIGN KEY ("finalAccountId") REFERENCES "FinalAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "FinalAccountEvidence" ADD CONSTRAINT "FinalAccountEvidence_finalAccountId_fkey" FOREIGN KEY ("finalAccountId") REFERENCES "FinalAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "FinalAccountEvidence" ADD CONSTRAINT "FinalAccountEvidence_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "FinalAccountHistory" ADD CONSTRAINT "FinalAccountHistory_finalAccountId_fkey" FOREIGN KEY ("finalAccountId") REFERENCES "FinalAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "FinalAccountHistory" ADD CONSTRAINT "FinalAccountHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
