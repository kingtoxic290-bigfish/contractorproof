-- Defects Liability Period & Warranty Management (additive)

DO $$ BEGIN CREATE TYPE "DefectsLiabilityPeriodStatus" AS ENUM ('REQUIRES_CONFIRMATION','NOT_STARTED','ACTIVE','EXPIRED','SUSPENDED','COMPLETED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "DefectsLiabilityPeriodSourceEvent" AS ENUM ('PRACTICAL_COMPLETION_ACCEPTANCE','FINAL_COMPLETION_ACCEPTANCE','CONTRACTUAL_DATE','OTHER_AUTHORIZED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "DefectClaimType" AS ENUM ('CONTRACTOR_LIABILITY_CLAIM','MANUFACTURER_SUPPLIER_WARRANTY','ROUTINE_MAINTENANCE','OUTSIDE_CONTRACTUAL_LIABILITY','UNDETERMINED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "DefectLiabilityDecision" AS ENUM ('PENDING_DECISION','CONTRACTOR_LIABLE','WARRANTY_PROVIDER_LIABLE','ROUTINE_MAINTENANCE','OUTSIDE_LIABILITY','DISPUTED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "WarrantyStatus" AS ENUM ('ACTIVE','EXPIRING','EXPIRED','CLAIMED','RESOLVED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "WarrantyClaimStatus" AS ENUM ('SUBMITTED','ACKNOWLEDGED','IN_PROGRESS','RESOLVED','REJECTED','CLOSED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "PostHandoverInspectionStatus" AS ENUM ('SCHEDULED','COMPLETED','VERIFIED','CANCELLED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE "ProjectDefectStatus" ADD VALUE IF NOT EXISTS 'ACKNOWLEDGED';
ALTER TYPE "ProjectDefectStatus" ADD VALUE IF NOT EXISTS 'INSPECTED';
ALTER TYPE "ProjectDefectStatus" ADD VALUE IF NOT EXISTS 'UNDER_RECTIFICATION';
ALTER TYPE "ProjectDefectStatus" ADD VALUE IF NOT EXISTS 'DISPUTED';

ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'DLP_CLAIM_REPORTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'DLP_CLAIM_ACK_OVERDUE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'DLP_INSPECTION_DUE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'DLP_RECTIFICATION_DUE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'DLP_CLIENT_VERIFICATION_OUTSTANDING';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'DLP_CLAIM_REOPENED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'DLP_CLAIM_DISPUTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'WARRANTY_EXPIRING';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'WARRANTY_CLAIM_AWAITING_RESPONSE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'DLP_PERIOD_EXPIRING';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'DLP_FINAL_COMPLETION_READY';

ALTER TABLE "ProjectDefect" ADD COLUMN IF NOT EXISTS "liabilityPeriodId" TEXT;
ALTER TABLE "ProjectDefect" ADD COLUMN IF NOT EXISTS "handoverItemId" TEXT;
ALTER TABLE "ProjectDefect" ADD COLUMN IF NOT EXISTS "warrantyItemId" TEXT;
ALTER TABLE "ProjectDefect" ADD COLUMN IF NOT EXISTS "claimType" "DefectClaimType" NOT NULL DEFAULT 'CONTRACTOR_LIABILITY_CLAIM';
ALTER TABLE "ProjectDefect" ADD COLUMN IF NOT EXISTS "liabilityDecision" "DefectLiabilityDecision" NOT NULL DEFAULT 'PENDING_DECISION';
ALTER TABLE "ProjectDefect" ADD COLUMN IF NOT EXISTS "liabilityDecisionReason" TEXT;
ALTER TABLE "ProjectDefect" ADD COLUMN IF NOT EXISTS "liabilityDecidedAt" TIMESTAMP(3);
ALTER TABLE "ProjectDefect" ADD COLUMN IF NOT EXISTS "liabilityDecidedById" TEXT;
ALTER TABLE "ProjectDefect" ADD COLUMN IF NOT EXISTS "acknowledgedAt" TIMESTAMP(3);
ALTER TABLE "ProjectDefect" ADD COLUMN IF NOT EXISTS "acknowledgedById" TEXT;
ALTER TABLE "ProjectDefect" ADD COLUMN IF NOT EXISTS "inspectedAt" TIMESTAMP(3);
ALTER TABLE "ProjectDefect" ADD COLUMN IF NOT EXISTS "inspectionFindings" TEXT;
ALTER TABLE "ProjectDefect" ADD COLUMN IF NOT EXISTS "proposedRemedy" TEXT;
ALTER TABLE "ProjectDefect" ADD COLUMN IF NOT EXISTS "agreedResponseDate" TIMESTAMP(3);
ALTER TABLE "ProjectDefect" ADD COLUMN IF NOT EXISTS "disputeReason" TEXT;

CREATE TABLE IF NOT EXISTS "DefectsLiabilityPeriod" (
  "id" TEXT NOT NULL, "projectId" TEXT NOT NULL, "title" TEXT NOT NULL DEFAULT 'Defects Liability Period',
  "status" "DefectsLiabilityPeriodStatus" NOT NULL DEFAULT 'REQUIRES_CONFIRMATION',
  "sourceEvent" "DefectsLiabilityPeriodSourceEvent" NOT NULL DEFAULT 'PRACTICAL_COMPLETION_ACCEPTANCE',
  "startDate" TIMESTAMP(3), "endDate" TIMESTAMP(3), "durationDays" INTEGER,
  "contractualSourceRef" TEXT, "contractualDocumentName" TEXT, "completionApplicationId" TEXT,
  "responsibleContractorId" TEXT, "clientUserId" TEXT,
  "requiresConfirmation" BOOLEAN NOT NULL DEFAULT true, "confirmationNote" TEXT, "timezone" TEXT, "metadata" JSONB,
  "createdById" TEXT NOT NULL, "decidedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DefectsLiabilityPeriod_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "DefectsLiabilityPeriodAmendment" (
  "id" TEXT NOT NULL, "liabilityPeriodId" TEXT NOT NULL, "projectId" TEXT NOT NULL, "action" TEXT NOT NULL,
  "previousStartDate" TIMESTAMP(3), "previousEndDate" TIMESTAMP(3), "newStartDate" TIMESTAMP(3), "newEndDate" TIMESTAMP(3),
  "previousStatus" TEXT, "newStatus" TEXT, "reason" TEXT, "contractualBasis" TEXT, "authorizationRef" TEXT,
  "authorizedById" TEXT NOT NULL, "authorizedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "details" JSONB,
  CONSTRAINT "DefectsLiabilityPeriodAmendment_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "WarrantyItem" (
  "id" TEXT NOT NULL, "projectId" TEXT NOT NULL, "assetOrItem" TEXT NOT NULL, "description" TEXT,
  "manufacturer" TEXT, "supplier" TEXT, "warrantyProvider" TEXT, "warrantyType" TEXT, "coverageDescription" TEXT,
  "startDate" TIMESTAMP(3), "expiryDate" TIMESTAMP(3), "certificateReference" TEXT, "conditions" TEXT, "exclusions" TEXT,
  "maintenanceRequirements" TEXT, "claimContact" TEXT, "claimReference" TEXT, "linkedHandoverItemId" TEXT, "linkedProcurementRef" TEXT,
  "status" "WarrantyStatus" NOT NULL DEFAULT 'ACTIVE', "metadata" JSONB, "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WarrantyItem_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "WarrantyItemEvidence" (
  "id" TEXT NOT NULL, "warrantyItemId" TEXT NOT NULL, "evidenceId" TEXT, "fileName" TEXT, "caption" TEXT, "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WarrantyItemEvidence_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "WarrantyClaim" (
  "id" TEXT NOT NULL, "warrantyItemId" TEXT NOT NULL, "projectId" TEXT NOT NULL, "defectId" TEXT, "reference" TEXT NOT NULL,
  "status" "WarrantyClaimStatus" NOT NULL DEFAULT 'SUBMITTED', "description" TEXT NOT NULL, "outcome" TEXT, "providerReference" TEXT, "responseNotes" TEXT,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "respondedAt" TIMESTAMP(3), "resolvedAt" TIMESTAMP(3),
  "createdById" TEXT NOT NULL, "decidedById" TEXT, "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WarrantyClaim_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "WarrantyClaimEvidence" (
  "id" TEXT NOT NULL, "warrantyClaimId" TEXT NOT NULL, "evidenceId" TEXT, "fileName" TEXT, "caption" TEXT, "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WarrantyClaimEvidence_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "WarrantyClaimHistory" (
  "id" TEXT NOT NULL, "warrantyClaimId" TEXT NOT NULL, "projectId" TEXT NOT NULL, "actorId" TEXT NOT NULL, "action" TEXT NOT NULL,
  "fromStatus" TEXT, "toStatus" TEXT, "reason" TEXT, "details" JSONB, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WarrantyClaimHistory_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "PostHandoverInspection" (
  "id" TEXT NOT NULL, "projectId" TEXT NOT NULL, "title" TEXT NOT NULL, "description" TEXT, "contractualBasis" TEXT,
  "isContractualObligation" BOOLEAN NOT NULL DEFAULT false, "requiredDate" TIMESTAMP(3), "intervalDays" INTEGER,
  "responsibleParty" TEXT, "responsibleUserId" TEXT, "status" "PostHandoverInspectionStatus" NOT NULL DEFAULT 'SCHEDULED',
  "completedAt" TIMESTAMP(3), "findings" TEXT, "verificationNotes" TEXT, "verifiedAt" TIMESTAMP(3), "verifiedById" TEXT,
  "resultingDefectId" TEXT, "resultingWarrantyClaimId" TEXT, "metadata" JSONB, "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PostHandoverInspection_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "PostHandoverInspectionEvidence" (
  "id" TEXT NOT NULL, "inspectionId" TEXT NOT NULL, "evidenceId" TEXT, "fileName" TEXT, "caption" TEXT, "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PostHandoverInspectionEvidence_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ProjectDefect_liabilityPeriodId_idx" ON "ProjectDefect"("liabilityPeriodId");
CREATE INDEX IF NOT EXISTS "ProjectDefect_handoverItemId_idx" ON "ProjectDefect"("handoverItemId");
CREATE INDEX IF NOT EXISTS "ProjectDefect_warrantyItemId_idx" ON "ProjectDefect"("warrantyItemId");
CREATE INDEX IF NOT EXISTS "DefectsLiabilityPeriod_projectId_status_idx" ON "DefectsLiabilityPeriod"("projectId","status");
CREATE INDEX IF NOT EXISTS "DefectsLiabilityPeriodAmendment_liabilityPeriodId_authorizedAt_idx" ON "DefectsLiabilityPeriodAmendment"("liabilityPeriodId","authorizedAt");
CREATE INDEX IF NOT EXISTS "DefectsLiabilityPeriodAmendment_projectId_idx" ON "DefectsLiabilityPeriodAmendment"("projectId");
CREATE INDEX IF NOT EXISTS "WarrantyItem_projectId_status_idx" ON "WarrantyItem"("projectId","status");
CREATE INDEX IF NOT EXISTS "WarrantyItem_expiryDate_idx" ON "WarrantyItem"("expiryDate");
CREATE INDEX IF NOT EXISTS "WarrantyItemEvidence_warrantyItemId_idx" ON "WarrantyItemEvidence"("warrantyItemId");
CREATE INDEX IF NOT EXISTS "WarrantyItemEvidence_evidenceId_idx" ON "WarrantyItemEvidence"("evidenceId");
CREATE UNIQUE INDEX IF NOT EXISTS "WarrantyClaim_projectId_reference_key" ON "WarrantyClaim"("projectId","reference");
CREATE INDEX IF NOT EXISTS "WarrantyClaim_warrantyItemId_status_idx" ON "WarrantyClaim"("warrantyItemId","status");
CREATE INDEX IF NOT EXISTS "WarrantyClaim_defectId_idx" ON "WarrantyClaim"("defectId");
CREATE INDEX IF NOT EXISTS "WarrantyClaimEvidence_warrantyClaimId_idx" ON "WarrantyClaimEvidence"("warrantyClaimId");
CREATE INDEX IF NOT EXISTS "WarrantyClaimEvidence_evidenceId_idx" ON "WarrantyClaimEvidence"("evidenceId");
CREATE INDEX IF NOT EXISTS "WarrantyClaimHistory_warrantyClaimId_createdAt_idx" ON "WarrantyClaimHistory"("warrantyClaimId","createdAt");
CREATE INDEX IF NOT EXISTS "WarrantyClaimHistory_projectId_idx" ON "WarrantyClaimHistory"("projectId");
CREATE INDEX IF NOT EXISTS "PostHandoverInspection_projectId_status_idx" ON "PostHandoverInspection"("projectId","status");
CREATE INDEX IF NOT EXISTS "PostHandoverInspection_requiredDate_idx" ON "PostHandoverInspection"("requiredDate");
CREATE INDEX IF NOT EXISTS "PostHandoverInspectionEvidence_inspectionId_idx" ON "PostHandoverInspectionEvidence"("inspectionId");
CREATE INDEX IF NOT EXISTS "PostHandoverInspectionEvidence_evidenceId_idx" ON "PostHandoverInspectionEvidence"("evidenceId");

DO $$ BEGIN ALTER TABLE "DefectsLiabilityPeriod" ADD CONSTRAINT "DefectsLiabilityPeriod_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "DefectsLiabilityPeriod" ADD CONSTRAINT "DefectsLiabilityPeriod_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "DefectsLiabilityPeriod" ADD CONSTRAINT "DefectsLiabilityPeriod_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "DefectsLiabilityPeriodAmendment" ADD CONSTRAINT "DefectsLiabilityPeriodAmendment_liabilityPeriodId_fkey" FOREIGN KEY ("liabilityPeriodId") REFERENCES "DefectsLiabilityPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ProjectDefect" ADD CONSTRAINT "ProjectDefect_liabilityPeriodId_fkey" FOREIGN KEY ("liabilityPeriodId") REFERENCES "DefectsLiabilityPeriod"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ProjectDefect" ADD CONSTRAINT "ProjectDefect_handoverItemId_fkey" FOREIGN KEY ("handoverItemId") REFERENCES "HandoverItem"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ProjectDefect" ADD CONSTRAINT "ProjectDefect_warrantyItemId_fkey" FOREIGN KEY ("warrantyItemId") REFERENCES "WarrantyItem"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WarrantyItem" ADD CONSTRAINT "WarrantyItem_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WarrantyItem" ADD CONSTRAINT "WarrantyItem_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WarrantyItem" ADD CONSTRAINT "WarrantyItem_linkedHandoverItemId_fkey" FOREIGN KEY ("linkedHandoverItemId") REFERENCES "HandoverItem"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WarrantyItemEvidence" ADD CONSTRAINT "WarrantyItemEvidence_warrantyItemId_fkey" FOREIGN KEY ("warrantyItemId") REFERENCES "WarrantyItem"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WarrantyItemEvidence" ADD CONSTRAINT "WarrantyItemEvidence_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WarrantyClaim" ADD CONSTRAINT "WarrantyClaim_warrantyItemId_fkey" FOREIGN KEY ("warrantyItemId") REFERENCES "WarrantyItem"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WarrantyClaim" ADD CONSTRAINT "WarrantyClaim_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WarrantyClaim" ADD CONSTRAINT "WarrantyClaim_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WarrantyClaimEvidence" ADD CONSTRAINT "WarrantyClaimEvidence_warrantyClaimId_fkey" FOREIGN KEY ("warrantyClaimId") REFERENCES "WarrantyClaim"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WarrantyClaimEvidence" ADD CONSTRAINT "WarrantyClaimEvidence_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WarrantyClaimHistory" ADD CONSTRAINT "WarrantyClaimHistory_warrantyClaimId_fkey" FOREIGN KEY ("warrantyClaimId") REFERENCES "WarrantyClaim"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "PostHandoverInspection" ADD CONSTRAINT "PostHandoverInspection_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "PostHandoverInspection" ADD CONSTRAINT "PostHandoverInspection_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "PostHandoverInspectionEvidence" ADD CONSTRAINT "PostHandoverInspectionEvidence_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "PostHandoverInspection"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "PostHandoverInspectionEvidence" ADD CONSTRAINT "PostHandoverInspectionEvidence_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
