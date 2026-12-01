-- Add malware scan outcome fields to EvidenceVersion
-- Additive only: no existing tables or columns are modified.

-- AddColumn
ALTER TABLE "EvidenceVersion" ADD COLUMN "scanStatus" TEXT NOT NULL DEFAULT 'CLEAN';
ALTER TABLE "EvidenceVersion" ADD COLUMN "scanThreat" TEXT;
ALTER TABLE "EvidenceVersion" ADD COLUMN "scanScanner" TEXT;
ALTER TABLE "EvidenceVersion" ADD COLUMN "scanAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "EvidenceVersion_scanStatus_idx" ON "EvidenceVersion"("scanStatus");
