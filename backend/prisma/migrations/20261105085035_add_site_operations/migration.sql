-- CreateEnum
CREATE TYPE "SiteDiaryStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'FINALIZED');

-- CreateEnum
CREATE TYPE "SiteInspectionOutcome" AS ENUM ('PENDING', 'PASS', 'FAIL', 'CONDITIONAL');

-- CreateEnum
CREATE TYPE "SiteCorrectiveActionStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'VERIFIED', 'CLOSED');

-- CreateEnum
CREATE TYPE "SiteIssueStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'BLOCKED', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "SiteIssuePriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "SiteVisibility" AS ENUM ('INTERNAL', 'SHARED_WITH_CLIENT');

-- CreateTable
CREATE TABLE "SiteDiary" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "reportDate" TIMESTAMP(3) NOT NULL,
    "summary" TEXT NOT NULL,
    "weather" TEXT,
    "siteConditions" TEXT,
    "workCarriedOut" TEXT,
    "delays" TEXT,
    "siteInstructions" TEXT,
    "safetyObservations" TEXT,
    "status" "SiteDiaryStatus" NOT NULL DEFAULT 'DRAFT',
    "visibility" "SiteVisibility" NOT NULL DEFAULT 'INTERNAL',
    "isFinalized" BOOLEAN NOT NULL DEFAULT false,
    "finalizedAt" TIMESTAMP(3),
    "finalizedById" TEXT,
    "supersedesId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteDiary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteDiaryActivity" (
    "id" TEXT NOT NULL,
    "diaryId" TEXT NOT NULL,
    "programmeId" TEXT,
    "stableActivityId" TEXT,
    "activityName" TEXT NOT NULL,
    "notes" TEXT,

    CONSTRAINT "SiteDiaryActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteDiaryEvidence" (
    "id" TEXT NOT NULL,
    "diaryId" TEXT NOT NULL,
    "evidenceId" TEXT,
    "projectDocumentId" TEXT,
    "fileName" TEXT,
    "caption" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteDiaryEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteInspection" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "programmeId" TEXT,
    "stableActivityId" TEXT,
    "inspectionDate" TIMESTAMP(3) NOT NULL,
    "inspectionType" TEXT NOT NULL,
    "location" TEXT,
    "checklist" TEXT,
    "observations" TEXT,
    "outcome" "SiteInspectionOutcome" NOT NULL DEFAULT 'PENDING',
    "visibility" "SiteVisibility" NOT NULL DEFAULT 'INTERNAL',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteInspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteCorrectiveAction" (
    "id" TEXT NOT NULL,
    "inspectionId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "responsibleUserId" TEXT,
    "responsibleWorkerId" TEXT,
    "targetDate" TIMESTAMP(3),
    "status" "SiteCorrectiveActionStatus" NOT NULL DEFAULT 'OPEN',
    "resolutionNotes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteCorrectiveAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteInspectionEvidence" (
    "id" TEXT NOT NULL,
    "inspectionId" TEXT NOT NULL,
    "evidenceId" TEXT,
    "projectDocumentId" TEXT,
    "fileName" TEXT,
    "caption" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteInspectionEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteIssue" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "programmeId" TEXT,
    "stableActivityId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "priority" "SiteIssuePriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "SiteIssueStatus" NOT NULL DEFAULT 'OPEN',
    "visibility" "SiteVisibility" NOT NULL DEFAULT 'INTERNAL',
    "dateRaised" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "targetResolutionDate" TIMESTAMP(3),
    "impactNotes" TEXT,
    "delayNotes" TEXT,
    "resolutionNotes" TEXT,
    "responsibleUserId" TEXT,
    "responsibleWorkerId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteIssue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteIssueHistory" (
    "id" TEXT NOT NULL,
    "issueId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "fromStatus" TEXT,
    "toStatus" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteIssueHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteIssueEvidence" (
    "id" TEXT NOT NULL,
    "issueId" TEXT NOT NULL,
    "evidenceId" TEXT,
    "projectDocumentId" TEXT,
    "fileName" TEXT,
    "caption" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteIssueEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SiteDiary_projectId_reportDate_idx" ON "SiteDiary"("projectId", "reportDate");

-- CreateIndex
CREATE INDEX "SiteDiary_projectId_status_idx" ON "SiteDiary"("projectId", "status");

-- CreateIndex
CREATE INDEX "SiteDiary_createdById_idx" ON "SiteDiary"("createdById");

-- CreateIndex
CREATE INDEX "SiteDiary_supersedesId_idx" ON "SiteDiary"("supersedesId");

-- CreateIndex
CREATE INDEX "SiteDiaryActivity_diaryId_idx" ON "SiteDiaryActivity"("diaryId");

-- CreateIndex
CREATE INDEX "SiteDiaryActivity_stableActivityId_idx" ON "SiteDiaryActivity"("stableActivityId");

-- CreateIndex
CREATE INDEX "SiteDiaryEvidence_diaryId_idx" ON "SiteDiaryEvidence"("diaryId");

-- CreateIndex
CREATE INDEX "SiteDiaryEvidence_evidenceId_idx" ON "SiteDiaryEvidence"("evidenceId");

-- CreateIndex
CREATE INDEX "SiteInspection_projectId_inspectionDate_idx" ON "SiteInspection"("projectId", "inspectionDate");

-- CreateIndex
CREATE INDEX "SiteInspection_projectId_outcome_idx" ON "SiteInspection"("projectId", "outcome");

-- CreateIndex
CREATE INDEX "SiteCorrectiveAction_inspectionId_idx" ON "SiteCorrectiveAction"("inspectionId");

-- CreateIndex
CREATE INDEX "SiteCorrectiveAction_projectId_status_idx" ON "SiteCorrectiveAction"("projectId", "status");

-- CreateIndex
CREATE INDEX "SiteInspectionEvidence_inspectionId_idx" ON "SiteInspectionEvidence"("inspectionId");

-- CreateIndex
CREATE INDEX "SiteInspectionEvidence_evidenceId_idx" ON "SiteInspectionEvidence"("evidenceId");

-- CreateIndex
CREATE INDEX "SiteIssue_projectId_status_idx" ON "SiteIssue"("projectId", "status");

-- CreateIndex
CREATE INDEX "SiteIssue_projectId_category_idx" ON "SiteIssue"("projectId", "category");

-- CreateIndex
CREATE INDEX "SiteIssue_projectId_priority_idx" ON "SiteIssue"("projectId", "priority");

-- CreateIndex
CREATE INDEX "SiteIssueHistory_issueId_createdAt_idx" ON "SiteIssueHistory"("issueId", "createdAt");

-- CreateIndex
CREATE INDEX "SiteIssueHistory_projectId_idx" ON "SiteIssueHistory"("projectId");

-- CreateIndex
CREATE INDEX "SiteIssueEvidence_issueId_idx" ON "SiteIssueEvidence"("issueId");

-- CreateIndex
CREATE INDEX "SiteIssueEvidence_evidenceId_idx" ON "SiteIssueEvidence"("evidenceId");

-- AddForeignKey
ALTER TABLE "SiteDiary" ADD CONSTRAINT "SiteDiary_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteDiary" ADD CONSTRAINT "SiteDiary_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteDiary" ADD CONSTRAINT "SiteDiary_finalizedById_fkey" FOREIGN KEY ("finalizedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteDiary" ADD CONSTRAINT "SiteDiary_supersedesId_fkey" FOREIGN KEY ("supersedesId") REFERENCES "SiteDiary"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteDiaryActivity" ADD CONSTRAINT "SiteDiaryActivity_diaryId_fkey" FOREIGN KEY ("diaryId") REFERENCES "SiteDiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteDiaryEvidence" ADD CONSTRAINT "SiteDiaryEvidence_diaryId_fkey" FOREIGN KEY ("diaryId") REFERENCES "SiteDiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteDiaryEvidence" ADD CONSTRAINT "SiteDiaryEvidence_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteInspection" ADD CONSTRAINT "SiteInspection_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteInspection" ADD CONSTRAINT "SiteInspection_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteCorrectiveAction" ADD CONSTRAINT "SiteCorrectiveAction_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "SiteInspection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteCorrectiveAction" ADD CONSTRAINT "SiteCorrectiveAction_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteCorrectiveAction" ADD CONSTRAINT "SiteCorrectiveAction_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteCorrectiveAction" ADD CONSTRAINT "SiteCorrectiveAction_responsibleUserId_fkey" FOREIGN KEY ("responsibleUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteCorrectiveAction" ADD CONSTRAINT "SiteCorrectiveAction_responsibleWorkerId_fkey" FOREIGN KEY ("responsibleWorkerId") REFERENCES "Worker"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteInspectionEvidence" ADD CONSTRAINT "SiteInspectionEvidence_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "SiteInspection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteInspectionEvidence" ADD CONSTRAINT "SiteInspectionEvidence_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteIssue" ADD CONSTRAINT "SiteIssue_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteIssue" ADD CONSTRAINT "SiteIssue_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteIssue" ADD CONSTRAINT "SiteIssue_responsibleUserId_fkey" FOREIGN KEY ("responsibleUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteIssue" ADD CONSTRAINT "SiteIssue_responsibleWorkerId_fkey" FOREIGN KEY ("responsibleWorkerId") REFERENCES "Worker"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteIssueHistory" ADD CONSTRAINT "SiteIssueHistory_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "SiteIssue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteIssueHistory" ADD CONSTRAINT "SiteIssueHistory_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteIssueHistory" ADD CONSTRAINT "SiteIssueHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteIssueEvidence" ADD CONSTRAINT "SiteIssueEvidence_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "SiteIssue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteIssueEvidence" ADD CONSTRAINT "SiteIssueEvidence_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence"("id") ON DELETE SET NULL ON UPDATE CASCADE;
