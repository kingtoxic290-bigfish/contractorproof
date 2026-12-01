-- Reconcile missing DisputeHold column from recorded-but-not-applied migration
ALTER TABLE "DisputeHold" ADD COLUMN IF NOT EXISTS "disputeId" TEXT;
CREATE INDEX IF NOT EXISTS "DisputeHold_disputeId_idx" ON "DisputeHold"("disputeId");
-- AlterTable
ALTER TABLE "PaymentReconciliation" ADD COLUMN     "providerRef" TEXT;

-- CreateTable
CREATE TABLE "ProgrammeTemplate" (
    "id" TEXT NOT NULL,
    "contractorId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isPrivate" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProgrammeTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgrammeTemplateVersion" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgrammeTemplateVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgrammeTemplateActivity" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "durationDays" INTEGER NOT NULL DEFAULT 0,
    "isMilestone" BOOLEAN NOT NULL DEFAULT false,
    "parentId" TEXT,

    CONSTRAINT "ProgrammeTemplateActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectProgramme" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "sourceTemplateVersionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectProgramme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgrammeActivity" (
    "id" TEXT NOT NULL,
    "programmeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "durationDays" INTEGER NOT NULL DEFAULT 0,
    "isMilestone" BOOLEAN NOT NULL DEFAULT false,
    "parentId" TEXT,

    CONSTRAINT "ProgrammeActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityDependency" (
    "id" TEXT NOT NULL,
    "programmeId" TEXT NOT NULL,
    "predecessorId" TEXT NOT NULL,
    "successorId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "offsetWorkingDays" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ActivityDependency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgrammeCalendar" (
    "id" TEXT NOT NULL,
    "programmeId" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "workingDays" INTEGER[],

    CONSTRAINT "ProgrammeCalendar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgrammeHoliday" (
    "id" TEXT NOT NULL,
    "calendarId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProgrammeHoliday_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgrammeCalendarException" (
    "id" TEXT NOT NULL,
    "calendarId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "isWorking" BOOLEAN NOT NULL,

    CONSTRAINT "ProgrammeCalendarException_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgrammeMilestone" (
    "id" TEXT NOT NULL,
    "programmeId" TEXT NOT NULL,
    "activityId" TEXT,
    "name" TEXT NOT NULL,

    CONSTRAINT "ProgrammeMilestone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgrammeSubmissionHistory" (
    "id" TEXT NOT NULL,
    "programmeId" TEXT NOT NULL,
    "submissionNo" INTEGER NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgrammeSubmissionHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgrammeApproval" (
    "id" TEXT NOT NULL,
    "programmeId" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgrammeApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgrammeBaseline" (
    "id" TEXT NOT NULL,
    "programmeId" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgrammeBaseline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgrammeComment" (
    "id" TEXT NOT NULL,
    "programmeId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgrammeComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProgrammeTemplate_contractorId_idx" ON "ProgrammeTemplate"("contractorId");

-- CreateIndex
CREATE UNIQUE INDEX "ProgrammeTemplateVersion_templateId_version_key" ON "ProgrammeTemplateVersion"("templateId", "version");

-- CreateIndex
CREATE INDEX "ProgrammeTemplateActivity_versionId_idx" ON "ProgrammeTemplateActivity"("versionId");

-- CreateIndex
CREATE INDEX "ProgrammeTemplateActivity_parentId_idx" ON "ProgrammeTemplateActivity"("parentId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectProgramme_projectId_key" ON "ProjectProgramme"("projectId");

-- CreateIndex
CREATE INDEX "ProjectProgramme_projectId_idx" ON "ProjectProgramme"("projectId");

-- CreateIndex
CREATE INDEX "ProgrammeActivity_programmeId_idx" ON "ProgrammeActivity"("programmeId");

-- CreateIndex
CREATE INDEX "ProgrammeActivity_parentId_idx" ON "ProgrammeActivity"("parentId");

-- CreateIndex
CREATE INDEX "ActivityDependency_programmeId_idx" ON "ActivityDependency"("programmeId");

-- CreateIndex
CREATE UNIQUE INDEX "ActivityDependency_programmeId_predecessorId_successorId_ty_key" ON "ActivityDependency"("programmeId", "predecessorId", "successorId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "ProgrammeCalendar_programmeId_key" ON "ProgrammeCalendar"("programmeId");

-- CreateIndex
CREATE INDEX "ProgrammeHoliday_calendarId_idx" ON "ProgrammeHoliday"("calendarId");

-- CreateIndex
CREATE INDEX "ProgrammeCalendarException_calendarId_idx" ON "ProgrammeCalendarException"("calendarId");

-- CreateIndex
CREATE INDEX "ProgrammeMilestone_programmeId_idx" ON "ProgrammeMilestone"("programmeId");

-- CreateIndex
CREATE UNIQUE INDEX "ProgrammeSubmissionHistory_programmeId_submissionNo_key" ON "ProgrammeSubmissionHistory"("programmeId", "submissionNo");

-- CreateIndex
CREATE INDEX "ProgrammeApproval_programmeId_idx" ON "ProgrammeApproval"("programmeId");

-- CreateIndex
CREATE INDEX "ProgrammeBaseline_programmeId_idx" ON "ProgrammeBaseline"("programmeId");

-- CreateIndex
CREATE INDEX "ProgrammeComment_programmeId_idx" ON "ProgrammeComment"("programmeId");

-- CreateIndex

-- CreateIndex

-- CreateIndex
CREATE UNIQUE INDEX "DisputeHold_disputeId_key" ON "DisputeHold"("disputeId");

-- AddForeignKey
ALTER TABLE "DisputeHold" ADD CONSTRAINT "DisputeHold_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "Dispute"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeTemplate" ADD CONSTRAINT "ProgrammeTemplate_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "Contractor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeTemplateVersion" ADD CONSTRAINT "ProgrammeTemplateVersion_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ProgrammeTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeTemplateActivity" ADD CONSTRAINT "ProgrammeTemplateActivity_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ProgrammeTemplateActivity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeTemplateActivity" ADD CONSTRAINT "ProgrammeTemplateActivity_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "ProgrammeTemplateVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectProgramme" ADD CONSTRAINT "ProjectProgramme_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeActivity" ADD CONSTRAINT "ProgrammeActivity_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ProgrammeActivity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeActivity" ADD CONSTRAINT "ProgrammeActivity_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "ProjectProgramme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityDependency" ADD CONSTRAINT "ActivityDependency_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "ProjectProgramme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityDependency" ADD CONSTRAINT "ActivityDependency_predecessorId_fkey" FOREIGN KEY ("predecessorId") REFERENCES "ProgrammeActivity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityDependency" ADD CONSTRAINT "ActivityDependency_successorId_fkey" FOREIGN KEY ("successorId") REFERENCES "ProgrammeActivity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeCalendar" ADD CONSTRAINT "ProgrammeCalendar_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "ProjectProgramme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeHoliday" ADD CONSTRAINT "ProgrammeHoliday_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "ProgrammeCalendar"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeCalendarException" ADD CONSTRAINT "ProgrammeCalendarException_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "ProgrammeCalendar"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeMilestone" ADD CONSTRAINT "ProgrammeMilestone_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "ProjectProgramme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeSubmissionHistory" ADD CONSTRAINT "ProgrammeSubmissionHistory_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "ProjectProgramme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeApproval" ADD CONSTRAINT "ProgrammeApproval_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "ProjectProgramme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeBaseline" ADD CONSTRAINT "ProgrammeBaseline_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "ProjectProgramme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeComment" ADD CONSTRAINT "ProgrammeComment_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "ProjectProgramme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

