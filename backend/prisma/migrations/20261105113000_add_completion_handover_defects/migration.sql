-- CreateEnum
DO $$ BEGIN CREATE TYPE "CompletionApplicationStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'CORRECTION_REQUESTED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "CompletionApplicationType" AS ENUM ('PRACTICAL_COMPLETION', 'FINAL_COMPLETION'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "HandoverItemStatus" AS ENUM ('REQUIRED', 'SUBMITTED', 'ACCEPTED', 'REJECTED', 'NOT_APPLICABLE'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "HandoverItemCategory" AS ENUM ('AS_BUILT_DRAWINGS', 'O_AND_M_MANUALS', 'WARRANTIES_CERTIFICATES', 'EQUIPMENT_ASSET_SCHEDULE', 'KEYS_ACCESS_DEVICES', 'TRAINING_DEMONSTRATION', 'OUTSTANDING_WORK', 'OTHER'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "ProjectDefectStatus" AS ENUM ('OPEN', 'RECTIFIED', 'VERIFIED_CLOSED', 'REOPENED', 'REJECTED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "ProjectDefectSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'COMPLETION_APPLICATION_SUBMITTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'COMPLETION_APPLICATION_CORRECTION_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'COMPLETION_APPLICATION_ACCEPTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'COMPLETION_APPLICATION_REJECTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'HANDOVER_ITEM_SUBMITTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'HANDOVER_ITEM_ACCEPTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'HANDOVER_ITEM_REJECTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'DEFECT_REPORTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'DEFECT_RECTIFIED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'DEFECT_VERIFIED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'DEFECT_REOPENED';

CREATE TABLE IF NOT EXISTS "CompletionApplication" (
  "id" TEXT NOT NULL, "projectId" TEXT NOT NULL, "reference" TEXT NOT NULL,
  "type" "CompletionApplicationType" NOT NULL DEFAULT 'PRACTICAL_COMPLETION',
  "status" "CompletionApplicationStatus" NOT NULL DEFAULT 'DRAFT',
  "version" INTEGER NOT NULL DEFAULT 1,
  "proposedCompletionDate" TIMESTAMP(3) NOT NULL,
  "completionStatement" TEXT NOT NULL,
  "outstandingWorkSummary" TEXT, "contractorNotes" TEXT,
  "createdById" TEXT NOT NULL, "submittedAt" TIMESTAMP(3), "submittedById" TEXT,
  "reviewedAt" TIMESTAMP(3), "reviewedById" TEXT, "decidedAt" TIMESTAMP(3), "decidedById" TEXT,
  "decisionReason" TEXT, "correctionRequest" TEXT, "acceptedAt" TIMESTAMP(3), "rejectedAt" TIMESTAMP(3), "withdrawnAt" TIMESTAMP(3),
  "linkedPaymentMilestoneRef" TEXT, "metadata" JSONB, "idempotencyKey" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CompletionApplication_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "CompletionApplicationEvidence" (
  "id" TEXT NOT NULL, "applicationId" TEXT NOT NULL, "evidenceId" TEXT, "fileName" TEXT, "caption" TEXT, "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CompletionApplicationEvidence_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "CompletionApplicationHistory" (
  "id" TEXT NOT NULL, "applicationId" TEXT NOT NULL, "projectId" TEXT NOT NULL, "actorId" TEXT NOT NULL, "action" TEXT NOT NULL,
  "fromStatus" TEXT, "toStatus" TEXT, "reason" TEXT, "details" JSONB, "version" INTEGER, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CompletionApplicationHistory_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "HandoverItem" (
  "id" TEXT NOT NULL, "projectId" TEXT NOT NULL, "category" "HandoverItemCategory" NOT NULL, "title" TEXT NOT NULL, "description" TEXT,
  "status" "HandoverItemStatus" NOT NULL DEFAULT 'REQUIRED', "required" BOOLEAN NOT NULL DEFAULT true,
  "responsibleUserId" TEXT, "responsibleLabel" TEXT, "dueDate" TIMESTAMP(3),
  "submittedAt" TIMESTAMP(3), "submittedById" TEXT, "acceptedAt" TIMESTAMP(3), "acceptedById" TEXT, "rejectedAt" TIMESTAMP(3), "rejectedById" TEXT,
  "decisionReason" TEXT, "completionApplicationId" TEXT, "visibility" "SiteVisibility" NOT NULL DEFAULT 'INTERNAL', "metadata" JSONB,
  "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "HandoverItem_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "HandoverItemEvidence" (
  "id" TEXT NOT NULL, "itemId" TEXT NOT NULL, "evidenceId" TEXT, "fileName" TEXT, "caption" TEXT, "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "HandoverItemEvidence_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "HandoverItemHistory" (
  "id" TEXT NOT NULL, "itemId" TEXT NOT NULL, "projectId" TEXT NOT NULL, "actorId" TEXT NOT NULL, "action" TEXT NOT NULL,
  "fromStatus" TEXT, "toStatus" TEXT, "reason" TEXT, "details" JSONB, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "HandoverItemHistory_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "ProjectDefect" (
  "id" TEXT NOT NULL, "projectId" TEXT NOT NULL, "reference" TEXT NOT NULL, "description" TEXT NOT NULL, "location" TEXT, "category" TEXT,
  "severity" "ProjectDefectSeverity" NOT NULL DEFAULT 'MEDIUM', "status" "ProjectDefectStatus" NOT NULL DEFAULT 'OPEN',
  "responsibleUserId" TEXT, "responsibleLabel" TEXT, "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "agreedRectificationDate" TIMESTAMP(3),
  "rectifiedAt" TIMESTAMP(3), "rectificationNotes" TEXT, "verifiedAt" TIMESTAMP(3), "verifiedById" TEXT, "closedAt" TIMESTAMP(3),
  "rejectionReason" TEXT, "reopenReason" TEXT, "reportedById" TEXT NOT NULL, "completionApplicationId" TEXT, "linkedSiteIssueId" TEXT,
  "visibility" "SiteVisibility" NOT NULL DEFAULT 'INTERNAL', "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProjectDefect_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "ProjectDefectEvidence" (
  "id" TEXT NOT NULL, "defectId" TEXT NOT NULL, "evidenceId" TEXT, "fileName" TEXT, "caption" TEXT, "kind" TEXT, "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProjectDefectEvidence_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "ProjectDefectHistory" (
  "id" TEXT NOT NULL, "defectId" TEXT NOT NULL, "projectId" TEXT NOT NULL, "actorId" TEXT NOT NULL, "action" TEXT NOT NULL,
  "fromStatus" TEXT, "toStatus" TEXT, "reason" TEXT, "details" JSONB, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProjectDefectHistory_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "CompletionApplication_projectId_reference_key" ON "CompletionApplication"("projectId","reference");
CREATE INDEX IF NOT EXISTS "CompletionApplication_projectId_status_idx" ON "CompletionApplication"("projectId","status");
CREATE INDEX IF NOT EXISTS "CompletionApplication_createdById_idx" ON "CompletionApplication"("createdById");
CREATE INDEX IF NOT EXISTS "CompletionApplicationEvidence_applicationId_idx" ON "CompletionApplicationEvidence"("applicationId");
CREATE INDEX IF NOT EXISTS "CompletionApplicationEvidence_evidenceId_idx" ON "CompletionApplicationEvidence"("evidenceId");
CREATE INDEX IF NOT EXISTS "CompletionApplicationHistory_applicationId_createdAt_idx" ON "CompletionApplicationHistory"("applicationId","createdAt");
CREATE INDEX IF NOT EXISTS "CompletionApplicationHistory_projectId_idx" ON "CompletionApplicationHistory"("projectId");
CREATE INDEX IF NOT EXISTS "HandoverItem_projectId_status_idx" ON "HandoverItem"("projectId","status");
CREATE INDEX IF NOT EXISTS "HandoverItem_projectId_category_idx" ON "HandoverItem"("projectId","category");
CREATE INDEX IF NOT EXISTS "HandoverItem_responsibleUserId_idx" ON "HandoverItem"("responsibleUserId");
CREATE INDEX IF NOT EXISTS "HandoverItemEvidence_itemId_idx" ON "HandoverItemEvidence"("itemId");
CREATE INDEX IF NOT EXISTS "HandoverItemEvidence_evidenceId_idx" ON "HandoverItemEvidence"("evidenceId");
CREATE INDEX IF NOT EXISTS "HandoverItemHistory_itemId_createdAt_idx" ON "HandoverItemHistory"("itemId","createdAt");
CREATE INDEX IF NOT EXISTS "HandoverItemHistory_projectId_idx" ON "HandoverItemHistory"("projectId");
CREATE UNIQUE INDEX IF NOT EXISTS "ProjectDefect_projectId_reference_key" ON "ProjectDefect"("projectId","reference");
CREATE INDEX IF NOT EXISTS "ProjectDefect_projectId_status_idx" ON "ProjectDefect"("projectId","status");
CREATE INDEX IF NOT EXISTS "ProjectDefect_linkedSiteIssueId_idx" ON "ProjectDefect"("linkedSiteIssueId");
CREATE INDEX IF NOT EXISTS "ProjectDefect_responsibleUserId_idx" ON "ProjectDefect"("responsibleUserId");
CREATE INDEX IF NOT EXISTS "ProjectDefectEvidence_defectId_idx" ON "ProjectDefectEvidence"("defectId");
CREATE INDEX IF NOT EXISTS "ProjectDefectEvidence_evidenceId_idx" ON "ProjectDefectEvidence"("evidenceId");
CREATE INDEX IF NOT EXISTS "ProjectDefectHistory_defectId_createdAt_idx" ON "ProjectDefectHistory"("defectId","createdAt");
CREATE INDEX IF NOT EXISTS "ProjectDefectHistory_projectId_idx" ON "ProjectDefectHistory"("projectId");

DO $$ BEGIN ALTER TABLE "CompletionApplication" ADD CONSTRAINT "CompletionApplication_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "CompletionApplication" ADD CONSTRAINT "CompletionApplication_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "CompletionApplication" ADD CONSTRAINT "CompletionApplication_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "CompletionApplicationEvidence" ADD CONSTRAINT "CompletionApplicationEvidence_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "CompletionApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "CompletionApplicationEvidence" ADD CONSTRAINT "CompletionApplicationEvidence_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "CompletionApplicationHistory" ADD CONSTRAINT "CompletionApplicationHistory_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "CompletionApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HandoverItem" ADD CONSTRAINT "HandoverItem_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HandoverItem" ADD CONSTRAINT "HandoverItem_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HandoverItem" ADD CONSTRAINT "HandoverItem_responsibleUserId_fkey" FOREIGN KEY ("responsibleUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HandoverItemEvidence" ADD CONSTRAINT "HandoverItemEvidence_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "HandoverItem"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HandoverItemEvidence" ADD CONSTRAINT "HandoverItemEvidence_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HandoverItemHistory" ADD CONSTRAINT "HandoverItemHistory_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "HandoverItem"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HandoverItemHistory" ADD CONSTRAINT "HandoverItemHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ProjectDefect" ADD CONSTRAINT "ProjectDefect_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ProjectDefect" ADD CONSTRAINT "ProjectDefect_reportedById_fkey" FOREIGN KEY ("reportedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ProjectDefect" ADD CONSTRAINT "ProjectDefect_responsibleUserId_fkey" FOREIGN KEY ("responsibleUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ProjectDefect" ADD CONSTRAINT "ProjectDefect_linkedSiteIssueId_fkey" FOREIGN KEY ("linkedSiteIssueId") REFERENCES "SiteIssue"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ProjectDefectEvidence" ADD CONSTRAINT "ProjectDefectEvidence_defectId_fkey" FOREIGN KEY ("defectId") REFERENCES "ProjectDefect"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ProjectDefectEvidence" ADD CONSTRAINT "ProjectDefectEvidence_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ProjectDefectHistory" ADD CONSTRAINT "ProjectDefectHistory_defectId_fkey" FOREIGN KEY ("defectId") REFERENCES "ProjectDefect"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ProjectDefectHistory" ADD CONSTRAINT "ProjectDefectHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
