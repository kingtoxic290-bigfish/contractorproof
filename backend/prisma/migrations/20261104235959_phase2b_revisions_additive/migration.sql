-- CreateEnum
CREATE TYPE "ProgrammeRevisionStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'WITHDRAWN');

-- AlterTable
ALTER TABLE "ProjectProgramme" ADD COLUMN "currentApprovedBaselineId" TEXT;

-- CreateIndex
CREATE INDEX "ProjectProgramme_currentApprovedBaselineId_idx" ON "ProjectProgramme"("currentApprovedBaselineId");

-- AlterTable
ALTER TABLE "ProgrammeBaseline" ADD COLUMN "revisionId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "ProgrammeBaseline_revisionId_key" ON "ProgrammeBaseline"("revisionId");

-- CreateIndex
CREATE INDEX "ProgrammeBaseline_revisionId_idx" ON "ProgrammeBaseline"("revisionId");

-- CreateTable
CREATE TABLE "ProgrammeRevision" (
    "id" TEXT NOT NULL,
    "programmeId" TEXT NOT NULL,
    "revisionNumber" INTEGER NOT NULL,
    "baseBaselineId" TEXT NOT NULL,
    "status" "ProgrammeRevisionStatus" NOT NULL,
    "title" TEXT,
    "reason" TEXT,
    "changeDescription" TEXT,
    "createdBy" TEXT,
    "submittedBy" TEXT,
    "submittedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "decisionReason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "programmeStartDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProgrammeRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgrammeRevisionActivity" (
    "id" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "sourceActivityId" TEXT,
    "name" TEXT NOT NULL,
    "durationDays" INTEGER NOT NULL DEFAULT 0,
    "isMilestone" BOOLEAN NOT NULL DEFAULT false,
    "parentId" TEXT,
    "wbsCode" TEXT,
    "calendarId" TEXT,
    "sequence" INTEGER,
    "startDate" TIMESTAMP(3),
    "finishDate" TIMESTAMP(3),
    "notes" TEXT,

    CONSTRAINT "ProgrammeRevisionActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgrammeRevisionDependency" (
    "id" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "predecessorId" TEXT NOT NULL,
    "successorId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "offsetWorkingDays" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProgrammeRevisionDependency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgrammeRevisionCalendar" (
    "id" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "workingDays" INTEGER[],

    CONSTRAINT "ProgrammeRevisionCalendar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgrammeRevisionHoliday" (
    "id" TEXT NOT NULL,
    "calendarId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProgrammeRevisionHoliday_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgrammeRevisionException" (
    "id" TEXT NOT NULL,
    "calendarId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "isWorking" BOOLEAN NOT NULL,

    CONSTRAINT "ProgrammeRevisionException_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgrammeRevisionMilestone" (
    "id" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "activityId" TEXT,
    "name" TEXT NOT NULL,

    CONSTRAINT "ProgrammeRevisionMilestone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgrammeRevisionEvent" (
    "id" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "actorId" TEXT,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgrammeRevisionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProgrammeRevision_programmeId_revisionNumber_key" ON "ProgrammeRevision"("programmeId", "revisionNumber");

-- CreateIndex
CREATE INDEX "ProgrammeRevision_programmeId_idx" ON "ProgrammeRevision"("programmeId");

-- CreateIndex
CREATE INDEX "ProgrammeRevision_baseBaselineId_idx" ON "ProgrammeRevision"("baseBaselineId");

-- CreateIndex
CREATE INDEX "ProgrammeRevision_status_idx" ON "ProgrammeRevision"("status");

-- CreateIndex
CREATE INDEX "ProgrammeRevisionActivity_revisionId_idx" ON "ProgrammeRevisionActivity"("revisionId");

-- CreateIndex
CREATE INDEX "ProgrammeRevisionActivity_sourceActivityId_idx" ON "ProgrammeRevisionActivity"("sourceActivityId");

-- CreateIndex
CREATE INDEX "ProgrammeRevisionActivity_parentId_idx" ON "ProgrammeRevisionActivity"("parentId");

-- CreateIndex
CREATE UNIQUE INDEX "ProgrammeRevisionDependency_revisionId_predecessorId_successorId_type_key" ON "ProgrammeRevisionDependency"("revisionId", "predecessorId", "successorId", "type");

-- CreateIndex
CREATE INDEX "ProgrammeRevisionDependency_revisionId_idx" ON "ProgrammeRevisionDependency"("revisionId");

-- CreateIndex
CREATE INDEX "ProgrammeRevisionDependency_predecessorId_idx" ON "ProgrammeRevisionDependency"("predecessorId");

-- CreateIndex
CREATE INDEX "ProgrammeRevisionDependency_successorId_idx" ON "ProgrammeRevisionDependency"("successorId");

-- CreateIndex
CREATE UNIQUE INDEX "ProgrammeRevisionCalendar_revisionId_key" ON "ProgrammeRevisionCalendar"("revisionId");

-- CreateIndex
CREATE INDEX "ProgrammeRevisionHoliday_calendarId_idx" ON "ProgrammeRevisionHoliday"("calendarId");

-- CreateIndex
CREATE INDEX "ProgrammeRevisionException_calendarId_idx" ON "ProgrammeRevisionException"("calendarId");

-- CreateIndex
CREATE INDEX "ProgrammeRevisionMilestone_revisionId_idx" ON "ProgrammeRevisionMilestone"("revisionId");

-- CreateIndex
CREATE INDEX "ProgrammeRevisionEvent_revisionId_idx" ON "ProgrammeRevisionEvent"("revisionId");

-- AddForeignKey
ALTER TABLE "ProjectProgramme" ADD CONSTRAINT "ProjectProgramme_currentApprovedBaselineId_fkey" FOREIGN KEY ("currentApprovedBaselineId") REFERENCES "ProgrammeBaseline"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeBaseline" ADD CONSTRAINT "ProgrammeBaseline_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "ProgrammeRevision"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeRevision" ADD CONSTRAINT "ProgrammeRevision_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "ProjectProgramme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeRevision" ADD CONSTRAINT "ProgrammeRevision_baseBaselineId_fkey" FOREIGN KEY ("baseBaselineId") REFERENCES "ProgrammeBaseline"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeRevisionActivity" ADD CONSTRAINT "ProgrammeRevisionActivity_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "ProgrammeRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeRevisionActivity" ADD CONSTRAINT "ProgrammeRevisionActivity_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ProgrammeRevisionActivity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeRevisionDependency" ADD CONSTRAINT "ProgrammeRevisionDependency_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "ProgrammeRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeRevisionDependency" ADD CONSTRAINT "ProgrammeRevisionDependency_predecessorId_fkey" FOREIGN KEY ("predecessorId") REFERENCES "ProgrammeRevisionActivity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeRevisionDependency" ADD CONSTRAINT "ProgrammeRevisionDependency_successorId_fkey" FOREIGN KEY ("successorId") REFERENCES "ProgrammeRevisionActivity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeRevisionCalendar" ADD CONSTRAINT "ProgrammeRevisionCalendar_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "ProgrammeRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeRevisionHoliday" ADD CONSTRAINT "ProgrammeRevisionHoliday_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "ProgrammeRevisionCalendar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeRevisionException" ADD CONSTRAINT "ProgrammeRevisionException_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "ProgrammeRevisionCalendar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeRevisionMilestone" ADD CONSTRAINT "ProgrammeRevisionMilestone_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "ProgrammeRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeRevisionEvent" ADD CONSTRAINT "ProgrammeRevisionEvent_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "ProgrammeRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE;
