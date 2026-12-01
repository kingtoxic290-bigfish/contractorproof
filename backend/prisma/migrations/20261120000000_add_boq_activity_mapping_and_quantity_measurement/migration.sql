-- Add BOQ-to-activity mapping (BoqActivityLink) and quantity measurement lifecycle (QuantityMeasurement)
-- Additive only: no existing tables or columns are modified.

-- CreateEnum
CREATE TYPE "BoqActivityLinkStatus" AS ENUM ('ACTIVE', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "MeasurementStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'REVIEWED', 'CERTIFIED', 'REJECTED', 'SUPERSEDED');

-- CreateTable
CREATE TABLE "BoqActivityLink" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "boqId" TEXT NOT NULL,
    "boqItemId" TEXT NOT NULL,
    "programmeId" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "baselineId" TEXT,
    "revisionId" TEXT,
    "plannedQuantity" NUMERIC(18,6) NOT NULL,
    "plannedRateMinor" INTEGER,
    "plannedAmountMinor" INTEGER,
    "status" "BoqActivityLinkStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "BoqActivityLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuantityMeasurement" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "programmeId" TEXT NOT NULL,
    "stableActivityId" TEXT NOT NULL,
    "boqItemId" TEXT NOT NULL,
    "boqActivityLinkId" TEXT,
    "measurementDate" TIMESTAMP(3) NOT NULL,
    "measuredQuantity" NUMERIC(18,6) NOT NULL,
    "unit" TEXT NOT NULL,
    "location" TEXT,
    "notes" TEXT,
    "evidenceId" TEXT,
    "projectDocumentId" TEXT,
    "status" "MeasurementStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedById" TEXT,
    "submittedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNotes" TEXT,
    "certifiedById" TEXT,
    "certifiedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "correctionReason" TEXT,
    "supersedesId" TEXT,
    CONSTRAINT "QuantityMeasurement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BoqActivityLink_boqItemId_activityId_active_idx" ON "BoqActivityLink"("boqItemId", "activityId") WHERE "status" = 'ACTIVE';
CREATE INDEX "BoqActivityLink_projectId_idx" ON "BoqActivityLink"("projectId");
CREATE INDEX "BoqActivityLink_boqItemId_idx" ON "BoqActivityLink"("boqItemId");
CREATE INDEX "BoqActivityLink_activityId_idx" ON "BoqActivityLink"("activityId");
CREATE INDEX "BoqActivityLink_programmeId_idx" ON "BoqActivityLink"("programmeId");
CREATE INDEX "BoqActivityLink_status_idx" ON "BoqActivityLink"("status");

-- CreateIndex
CREATE INDEX "QuantityMeasurement_projectId_idx" ON "QuantityMeasurement"("projectId");
CREATE INDEX "QuantityMeasurement_programmeId_idx" ON "QuantityMeasurement"("programmeId");
CREATE INDEX "QuantityMeasurement_stableActivityId_idx" ON "QuantityMeasurement"("stableActivityId");
CREATE INDEX "QuantityMeasurement_boqItemId_idx" ON "QuantityMeasurement"("boqItemId");
CREATE INDEX "QuantityMeasurement_boqActivityLinkId_idx" ON "QuantityMeasurement"("boqActivityLinkId");
CREATE INDEX "QuantityMeasurement_status_idx" ON "QuantityMeasurement"("status");
CREATE INDEX "QuantityMeasurement_supersedesId_idx" ON "QuantityMeasurement"("supersedesId");

-- AddForeignKey - BoqActivityLink
ALTER TABLE "BoqActivityLink" ADD CONSTRAINT "BoqActivityLink_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BoqActivityLink" ADD CONSTRAINT "BoqActivityLink_boqId_fkey" FOREIGN KEY ("boqId") REFERENCES "Boq"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BoqActivityLink" ADD CONSTRAINT "BoqActivityLink_boqItemId_fkey" FOREIGN KEY ("boqItemId") REFERENCES "BoqItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BoqActivityLink" ADD CONSTRAINT "BoqActivityLink_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "ProjectProgramme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BoqActivityLink" ADD CONSTRAINT "BoqActivityLink_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "ProgrammeActivity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BoqActivityLink" ADD CONSTRAINT "BoqActivityLink_baselineId_fkey" FOREIGN KEY ("baselineId") REFERENCES "ProgrammeBaseline"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BoqActivityLink" ADD CONSTRAINT "BoqActivityLink_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "ProgrammeRevision"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BoqActivityLink" ADD CONSTRAINT "BoqActivityLink_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey - QuantityMeasurement
ALTER TABLE "QuantityMeasurement" ADD CONSTRAINT "QuantityMeasurement_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "QuantityMeasurement" ADD CONSTRAINT "QuantityMeasurement_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "ProjectProgramme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "QuantityMeasurement" ADD CONSTRAINT "QuantityMeasurement_boqItemId_fkey" FOREIGN KEY ("boqItemId") REFERENCES "BoqItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "QuantityMeasurement" ADD CONSTRAINT "QuantityMeasurement_boqActivityLinkId_fkey" FOREIGN KEY ("boqActivityLinkId") REFERENCES "BoqActivityLink"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "QuantityMeasurement" ADD CONSTRAINT "QuantityMeasurement_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "QuantityMeasurement" ADD CONSTRAINT "QuantityMeasurement_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "QuantityMeasurement" ADD CONSTRAINT "QuantityMeasurement_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "QuantityMeasurement" ADD CONSTRAINT "QuantityMeasurement_certifiedById_fkey" FOREIGN KEY ("certifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "QuantityMeasurement" ADD CONSTRAINT "QuantityMeasurement_supersedesId_fkey" FOREIGN KEY ("supersedesId") REFERENCES "QuantityMeasurement"("id") ON DELETE SET NULL ON UPDATE CASCADE;
