-- Contract Administration: Variations & Extensions of Time (additive)
-- Preserves legacy ContractVariation/BoqVariation/payment/programme flows.
-- Contractual impact applies ONLY via explicit authorized approval records.
-- No escrow release, no payment approval, no payment milestone mutation.

-- CreateEnum
CREATE TYPE "ContractAdminVariationStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'CLARIFICATION_REQUESTED', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "ContractAdminEotStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'CLARIFICATION_REQUESTED', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "ContractualImpactType" AS ENUM ('VARIATION', 'EXTENSION_OF_TIME');

-- CreateEnum
CREATE TYPE "ContractualImpactStatus" AS ENUM ('APPLIED', 'SUPERSEDED');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CONTRACT_VARIATION_SUBMITTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CONTRACT_VARIATION_REVIEW';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CONTRACT_VARIATION_CLARIFICATION';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CONTRACT_VARIATION_DECIDED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CONTRACT_VARIATION_WITHDRAWN';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EOT_SUBMITTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EOT_REVIEW';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EOT_CLARIFICATION';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EOT_DECIDED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EOT_WITHDRAWN';

-- CreateTable
CREATE TABLE "ContractAdminVariation" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "reason" TEXT,
    "status" "ContractAdminVariationStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "decidedAt" TIMESTAMP(3),
    "withdrawnAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "submittedById" TEXT,
    "reviewedById" TEXT,
    "decidedById" TEXT,
    "withdrawnById" TEXT,
    "claimedCostMinor" INTEGER,
    "assessedCostMinor" INTEGER,
    "approvedCostMinor" INTEGER,
    "currency" TEXT NOT NULL DEFAULT 'TZS',
    "boqImpactSummary" TEXT,
    "scheduleImpactSummary" TEXT,
    "clarificationRequest" TEXT,
    "decisionReason" TEXT,
    "supersededById" TEXT,
    "supersedesId" TEXT,
    "linkedCommunicationId" TEXT,
    "linkedProgrammeId" TEXT,
    "stableActivityId" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContractAdminVariation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractAdminVariationItem" (
    "id" TEXT NOT NULL,
    "variationId" TEXT NOT NULL,
    "itemType" TEXT NOT NULL DEFAULT 'ADDITION',
    "boqItemId" TEXT,
    "description" TEXT NOT NULL,
    "unit" TEXT,
    "quantity" DECIMAL(18,6),
    "rateMinor" INTEGER,
    "amountMinor" INTEGER NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContractAdminVariationItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractAdminVariationEvidence" (
    "id" TEXT NOT NULL,
    "variationId" TEXT NOT NULL,
    "evidenceId" TEXT,
    "fileName" TEXT,
    "caption" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContractAdminVariationEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractAdminVariationHistory" (
    "id" TEXT NOT NULL,
    "variationId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "fromStatus" TEXT,
    "toStatus" TEXT,
    "reason" TEXT,
    "details" JSONB,
    "version" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContractAdminVariationHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExtensionOfTimeApplication" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "delayEventDescription" TEXT NOT NULL,
    "contractualBasis" TEXT,
    "status" "ContractAdminEotStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "decidedAt" TIMESTAMP(3),
    "withdrawnAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "submittedById" TEXT,
    "reviewedById" TEXT,
    "decidedById" TEXT,
    "withdrawnById" TEXT,
    "claimedDays" INTEGER,
    "assessedDays" INTEGER,
    "approvedDays" INTEGER,
    "mitigationMeasures" TEXT,
    "clarificationRequest" TEXT,
    "decisionReason" TEXT,
    "linkedProgrammeId" TEXT,
    "linkedProgrammeRevisionId" TEXT,
    "linkedCommunicationId" TEXT,
    "stableActivityId" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExtensionOfTimeApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExtensionOfTimeEvidence" (
    "id" TEXT NOT NULL,
    "eotId" TEXT NOT NULL,
    "evidenceId" TEXT,
    "fileName" TEXT,
    "caption" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExtensionOfTimeEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExtensionOfTimeHistory" (
    "id" TEXT NOT NULL,
    "eotId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "fromStatus" TEXT,
    "toStatus" TEXT,
    "reason" TEXT,
    "details" JSONB,
    "version" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExtensionOfTimeHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractualAmendment" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "impactType" "ContractualImpactType" NOT NULL,
    "status" "ContractualImpactStatus" NOT NULL DEFAULT 'APPLIED',
    "variationId" TEXT,
    "eotId" TEXT,
    "contractId" TEXT,
    "paymentAgreementId" TEXT,
    "paymentAgreementVersionBefore" INTEGER,
    "paymentAgreementVersionAfter" INTEGER,
    "beforeContractValueMinor" INTEGER,
    "afterContractValueMinor" INTEGER,
    "beforeContractEndDate" TIMESTAMP(3),
    "afterContractEndDate" TIMESTAMP(3),
    "approvedCostDeltaMinor" INTEGER,
    "approvedDaysDelta" INTEGER,
    "approvedById" TEXT NOT NULL,
    "approvedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT,
    "details" JSONB,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContractualAmendment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ContractAdminVariation_supersededById_key" ON "ContractAdminVariation"("supersededById");
CREATE INDEX "ContractAdminVariation_projectId_status_idx" ON "ContractAdminVariation"("projectId", "status");
CREATE INDEX "ContractAdminVariation_projectId_createdAt_idx" ON "ContractAdminVariation"("projectId", "createdAt");
CREATE INDEX "ContractAdminVariation_linkedCommunicationId_idx" ON "ContractAdminVariation"("linkedCommunicationId");
CREATE UNIQUE INDEX "ContractAdminVariation_projectId_reference_key" ON "ContractAdminVariation"("projectId", "reference");
CREATE UNIQUE INDEX "ContractAdminVariation_projectId_createdById_idempotencyKey_key" ON "ContractAdminVariation"("projectId", "createdById", "idempotencyKey");

CREATE INDEX "ContractAdminVariationItem_variationId_idx" ON "ContractAdminVariationItem"("variationId");
CREATE INDEX "ContractAdminVariationItem_boqItemId_idx" ON "ContractAdminVariationItem"("boqItemId");
CREATE INDEX "ContractAdminVariationEvidence_variationId_idx" ON "ContractAdminVariationEvidence"("variationId");
CREATE INDEX "ContractAdminVariationEvidence_evidenceId_idx" ON "ContractAdminVariationEvidence"("evidenceId");
CREATE INDEX "ContractAdminVariationHistory_variationId_createdAt_idx" ON "ContractAdminVariationHistory"("variationId", "createdAt");
CREATE INDEX "ContractAdminVariationHistory_projectId_idx" ON "ContractAdminVariationHistory"("projectId");

CREATE INDEX "ExtensionOfTimeApplication_projectId_status_idx" ON "ExtensionOfTimeApplication"("projectId", "status");
CREATE INDEX "ExtensionOfTimeApplication_projectId_createdAt_idx" ON "ExtensionOfTimeApplication"("projectId", "createdAt");
CREATE INDEX "ExtensionOfTimeApplication_linkedProgrammeId_idx" ON "ExtensionOfTimeApplication"("linkedProgrammeId");
CREATE INDEX "ExtensionOfTimeApplication_linkedCommunicationId_idx" ON "ExtensionOfTimeApplication"("linkedCommunicationId");
CREATE UNIQUE INDEX "ExtensionOfTimeApplication_projectId_reference_key" ON "ExtensionOfTimeApplication"("projectId", "reference");
CREATE UNIQUE INDEX "ExtensionOfTimeApplication_projectId_createdById_idempotency_key" ON "ExtensionOfTimeApplication"("projectId", "createdById", "idempotencyKey");

CREATE INDEX "ExtensionOfTimeEvidence_eotId_idx" ON "ExtensionOfTimeEvidence"("eotId");
CREATE INDEX "ExtensionOfTimeEvidence_evidenceId_idx" ON "ExtensionOfTimeEvidence"("evidenceId");
CREATE INDEX "ExtensionOfTimeHistory_eotId_createdAt_idx" ON "ExtensionOfTimeHistory"("eotId", "createdAt");
CREATE INDEX "ExtensionOfTimeHistory_projectId_idx" ON "ExtensionOfTimeHistory"("projectId");

CREATE UNIQUE INDEX "ContractualAmendment_idempotencyKey_key" ON "ContractualAmendment"("idempotencyKey");
CREATE INDEX "ContractualAmendment_projectId_createdAt_idx" ON "ContractualAmendment"("projectId", "createdAt");
CREATE INDEX "ContractualAmendment_variationId_idx" ON "ContractualAmendment"("variationId");
CREATE INDEX "ContractualAmendment_eotId_idx" ON "ContractualAmendment"("eotId");
CREATE INDEX "ContractualAmendment_paymentAgreementId_idx" ON "ContractualAmendment"("paymentAgreementId");

-- AddForeignKey
ALTER TABLE "ContractAdminVariation" ADD CONSTRAINT "ContractAdminVariation_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ContractAdminVariation" ADD CONSTRAINT "ContractAdminVariation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ContractAdminVariation" ADD CONSTRAINT "ContractAdminVariation_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContractAdminVariation" ADD CONSTRAINT "ContractAdminVariation_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContractAdminVariation" ADD CONSTRAINT "ContractAdminVariation_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContractAdminVariation" ADD CONSTRAINT "ContractAdminVariation_withdrawnById_fkey" FOREIGN KEY ("withdrawnById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContractAdminVariation" ADD CONSTRAINT "ContractAdminVariation_supersededById_fkey" FOREIGN KEY ("supersededById") REFERENCES "ContractAdminVariation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ContractAdminVariationItem" ADD CONSTRAINT "ContractAdminVariationItem_variationId_fkey" FOREIGN KEY ("variationId") REFERENCES "ContractAdminVariation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContractAdminVariationItem" ADD CONSTRAINT "ContractAdminVariationItem_boqItemId_fkey" FOREIGN KEY ("boqItemId") REFERENCES "BoqItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ContractAdminVariationEvidence" ADD CONSTRAINT "ContractAdminVariationEvidence_variationId_fkey" FOREIGN KEY ("variationId") REFERENCES "ContractAdminVariation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContractAdminVariationEvidence" ADD CONSTRAINT "ContractAdminVariationEvidence_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ContractAdminVariationHistory" ADD CONSTRAINT "ContractAdminVariationHistory_variationId_fkey" FOREIGN KEY ("variationId") REFERENCES "ContractAdminVariation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContractAdminVariationHistory" ADD CONSTRAINT "ContractAdminVariationHistory_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ContractAdminVariationHistory" ADD CONSTRAINT "ContractAdminVariationHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ExtensionOfTimeApplication" ADD CONSTRAINT "ExtensionOfTimeApplication_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ExtensionOfTimeApplication" ADD CONSTRAINT "ExtensionOfTimeApplication_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ExtensionOfTimeApplication" ADD CONSTRAINT "ExtensionOfTimeApplication_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ExtensionOfTimeApplication" ADD CONSTRAINT "ExtensionOfTimeApplication_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ExtensionOfTimeApplication" ADD CONSTRAINT "ExtensionOfTimeApplication_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ExtensionOfTimeApplication" ADD CONSTRAINT "ExtensionOfTimeApplication_withdrawnById_fkey" FOREIGN KEY ("withdrawnById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ExtensionOfTimeEvidence" ADD CONSTRAINT "ExtensionOfTimeEvidence_eotId_fkey" FOREIGN KEY ("eotId") REFERENCES "ExtensionOfTimeApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExtensionOfTimeEvidence" ADD CONSTRAINT "ExtensionOfTimeEvidence_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ExtensionOfTimeHistory" ADD CONSTRAINT "ExtensionOfTimeHistory_eotId_fkey" FOREIGN KEY ("eotId") REFERENCES "ExtensionOfTimeApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExtensionOfTimeHistory" ADD CONSTRAINT "ExtensionOfTimeHistory_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ExtensionOfTimeHistory" ADD CONSTRAINT "ExtensionOfTimeHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ContractualAmendment" ADD CONSTRAINT "ContractualAmendment_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ContractualAmendment" ADD CONSTRAINT "ContractualAmendment_variationId_fkey" FOREIGN KEY ("variationId") REFERENCES "ContractAdminVariation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContractualAmendment" ADD CONSTRAINT "ContractualAmendment_eotId_fkey" FOREIGN KEY ("eotId") REFERENCES "ExtensionOfTimeApplication"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContractualAmendment" ADD CONSTRAINT "ContractualAmendment_paymentAgreementId_fkey" FOREIGN KEY ("paymentAgreementId") REFERENCES "PaymentAgreement"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContractualAmendment" ADD CONSTRAINT "ContractualAmendment_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
