-- CreateEnum
CREATE TYPE "ActivityExecutionStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED');

-- DropIndex
DROP INDEX "BoqTemplate_createdById_idx";

-- CreateTable
CREATE TABLE "ActivityExecution" (
    "id" TEXT NOT NULL,
    "programmeId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "stableActivityId" TEXT NOT NULL,
    "baselineId" TEXT,
    "status" "ActivityExecutionStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "percentComplete" INTEGER NOT NULL DEFAULT 0,
    "actualStartDate" TIMESTAMP(3),
    "actualFinishDate" TIMESTAMP(3),
    "remainingDurationDays" INTEGER,
    "lastProgressUpdateId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActivityExecution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityProgressUpdate" (
    "id" TEXT NOT NULL,
    "executionId" TEXT NOT NULL,
    "programmeId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "stableActivityId" TEXT NOT NULL,
    "baselineId" TEXT,
    "status" "ActivityExecutionStatus" NOT NULL,
    "percentComplete" INTEGER NOT NULL,
    "actualStartDate" TIMESTAMP(3),
    "actualFinishDate" TIMESTAMP(3),
    "remainingDurationDays" INTEGER,
    "progressNote" TEXT,
    "delayHoldReason" TEXT,
    "correctionReason" TEXT,
    "isCorrection" BOOLEAN NOT NULL DEFAULT false,
    "reportedById" TEXT NOT NULL,
    "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityProgressUpdate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityProgressEvidence" (
    "id" TEXT NOT NULL,
    "executionId" TEXT NOT NULL,
    "progressUpdateId" TEXT NOT NULL,
    "evidenceId" TEXT,
    "projectDocumentId" TEXT,
    "fileName" TEXT,
    "storageKey" TEXT,
    "mimeType" TEXT,

    CONSTRAINT "ActivityProgressEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ActivityExecution_lastProgressUpdateId_key" ON "ActivityExecution"("lastProgressUpdateId");

-- CreateIndex
CREATE INDEX "ActivityExecution_projectId_idx" ON "ActivityExecution"("projectId");

-- CreateIndex
CREATE INDEX "ActivityExecution_programmeId_idx" ON "ActivityExecution"("programmeId");

-- CreateIndex
CREATE INDEX "ActivityExecution_stableActivityId_idx" ON "ActivityExecution"("stableActivityId");

-- CreateIndex
CREATE INDEX "ActivityExecution_baselineId_idx" ON "ActivityExecution"("baselineId");

-- CreateIndex
CREATE UNIQUE INDEX "ActivityExecution_programmeId_stableActivityId_key" ON "ActivityExecution"("programmeId", "stableActivityId");

-- CreateIndex
CREATE INDEX "ActivityProgressUpdate_executionId_idx" ON "ActivityProgressUpdate"("executionId");

-- CreateIndex
CREATE INDEX "ActivityProgressUpdate_programmeId_stableActivityId_idx" ON "ActivityProgressUpdate"("programmeId", "stableActivityId");

-- CreateIndex
CREATE INDEX "ActivityProgressUpdate_projectId_idx" ON "ActivityProgressUpdate"("projectId");

-- CreateIndex
CREATE INDEX "ActivityProgressUpdate_reportedById_idx" ON "ActivityProgressUpdate"("reportedById");

-- CreateIndex
CREATE INDEX "ActivityProgressUpdate_reportedAt_idx" ON "ActivityProgressUpdate"("reportedAt");

-- CreateIndex
CREATE INDEX "ActivityProgressEvidence_executionId_idx" ON "ActivityProgressEvidence"("executionId");

-- CreateIndex
CREATE INDEX "ActivityProgressEvidence_progressUpdateId_idx" ON "ActivityProgressEvidence"("progressUpdateId");

-- CreateIndex
CREATE INDEX "ActivityProgressEvidence_evidenceId_idx" ON "ActivityProgressEvidence"("evidenceId");

-- CreateIndex
CREATE INDEX "BoqTemplate_category_idx" ON "BoqTemplate"("category");

-- CreateIndex
CREATE INDEX "BoqTemplate_isReusable_idx" ON "BoqTemplate"("isReusable");

-- AddForeignKey
ALTER TABLE "ActivityExecution" ADD CONSTRAINT "ActivityExecution_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "ProjectProgramme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityExecution" ADD CONSTRAINT "ActivityExecution_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityExecution" ADD CONSTRAINT "ActivityExecution_baselineId_fkey" FOREIGN KEY ("baselineId") REFERENCES "ProgrammeBaseline"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityExecution" ADD CONSTRAINT "ActivityExecution_lastProgressUpdateId_fkey" FOREIGN KEY ("lastProgressUpdateId") REFERENCES "ActivityProgressUpdate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityProgressUpdate" ADD CONSTRAINT "ActivityProgressUpdate_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "ActivityExecution"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityProgressUpdate" ADD CONSTRAINT "ActivityProgressUpdate_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "ProjectProgramme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityProgressUpdate" ADD CONSTRAINT "ActivityProgressUpdate_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityProgressUpdate" ADD CONSTRAINT "ActivityProgressUpdate_baselineId_fkey" FOREIGN KEY ("baselineId") REFERENCES "ProgrammeBaseline"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityProgressUpdate" ADD CONSTRAINT "ActivityProgressUpdate_reportedById_fkey" FOREIGN KEY ("reportedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityProgressEvidence" ADD CONSTRAINT "ActivityProgressEvidence_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "ActivityExecution"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityProgressEvidence" ADD CONSTRAINT "ActivityProgressEvidence_progressUpdateId_fkey" FOREIGN KEY ("progressUpdateId") REFERENCES "ActivityProgressUpdate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "ProgrammeRevisionDependency_revisionId_predecessorId_successorI" RENAME TO "ProgrammeRevisionDependency_revisionId_predecessorId_succes_key";
