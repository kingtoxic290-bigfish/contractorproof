-- CreateEnum
CREATE TYPE "CommunicationCategory" AS ENUM ('RFI', 'CLARIFICATION', 'INSTRUCTION', 'GENERAL', 'DECISION');

-- CreateEnum
CREATE TYPE "CommunicationPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "CommunicationStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'AWAITING_RESPONSE', 'RESPONDED', 'ACKNOWLEDGED', 'CLOSED', 'REOPENED');

-- CreateEnum
CREATE TYPE "CommunicationVisibility" AS ENUM ('INTERNAL', 'SHARED');

-- CreateTable
CREATE TABLE "ProjectCommunication" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" "CommunicationCategory" NOT NULL,
    "priority" "CommunicationPriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "CommunicationStatus" NOT NULL DEFAULT 'DRAFT',
    "visibility" "CommunicationVisibility" NOT NULL DEFAULT 'SHARED',
    "raisedById" TEXT NOT NULL,
    "addressedToUserId" TEXT,
    "responsibleParty" TEXT,
    "dueDate" TIMESTAMP(3),
    "programmeId" TEXT,
    "stableActivityId" TEXT,
    "siteIssueId" TEXT,
    "siteDiaryId" TEXT,
    "possibleVariation" BOOLEAN NOT NULL DEFAULT false,
    "possibleDelay" BOOLEAN NOT NULL DEFAULT false,
    "requiresAcknowledgement" BOOLEAN NOT NULL DEFAULT false,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectCommunication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectCommunicationMessage" (
    "id" TEXT NOT NULL,
    "communicationId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "messageType" TEXT NOT NULL DEFAULT 'MESSAGE',
    "body" TEXT NOT NULL,
    "statusAfter" "CommunicationStatus",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectCommunicationMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectCommunicationHistory" (
    "id" TEXT NOT NULL,
    "communicationId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "fromStatus" TEXT,
    "toStatus" TEXT,
    "reason" TEXT,
    "details" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectCommunicationHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectCommunicationEvidence" (
    "id" TEXT NOT NULL,
    "communicationId" TEXT NOT NULL,
    "messageId" TEXT,
    "evidenceId" TEXT,
    "projectDocumentId" TEXT,
    "fileName" TEXT,
    "caption" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectCommunicationEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProjectCommunication_projectId_status_idx" ON "ProjectCommunication"("projectId", "status");

-- CreateIndex
CREATE INDEX "ProjectCommunication_projectId_category_idx" ON "ProjectCommunication"("projectId", "category");

-- CreateIndex
CREATE INDEX "ProjectCommunication_projectId_dueDate_idx" ON "ProjectCommunication"("projectId", "dueDate");

-- CreateIndex
CREATE INDEX "ProjectCommunication_raisedById_idx" ON "ProjectCommunication"("raisedById");

-- CreateIndex
CREATE INDEX "ProjectCommunication_addressedToUserId_idx" ON "ProjectCommunication"("addressedToUserId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectCommunication_projectId_reference_key" ON "ProjectCommunication"("projectId", "reference");

-- CreateIndex
CREATE INDEX "ProjectCommunicationMessage_communicationId_createdAt_idx" ON "ProjectCommunicationMessage"("communicationId", "createdAt");

-- CreateIndex
CREATE INDEX "ProjectCommunicationMessage_projectId_idx" ON "ProjectCommunicationMessage"("projectId");

-- CreateIndex
CREATE INDEX "ProjectCommunicationHistory_communicationId_createdAt_idx" ON "ProjectCommunicationHistory"("communicationId", "createdAt");

-- CreateIndex
CREATE INDEX "ProjectCommunicationHistory_projectId_idx" ON "ProjectCommunicationHistory"("projectId");

-- CreateIndex
CREATE INDEX "ProjectCommunicationEvidence_communicationId_idx" ON "ProjectCommunicationEvidence"("communicationId");

-- CreateIndex
CREATE INDEX "ProjectCommunicationEvidence_evidenceId_idx" ON "ProjectCommunicationEvidence"("evidenceId");

-- AddForeignKey
ALTER TABLE "ProjectCommunication" ADD CONSTRAINT "ProjectCommunication_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectCommunication" ADD CONSTRAINT "ProjectCommunication_raisedById_fkey" FOREIGN KEY ("raisedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectCommunication" ADD CONSTRAINT "ProjectCommunication_addressedToUserId_fkey" FOREIGN KEY ("addressedToUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectCommunicationMessage" ADD CONSTRAINT "ProjectCommunicationMessage_communicationId_fkey" FOREIGN KEY ("communicationId") REFERENCES "ProjectCommunication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectCommunicationMessage" ADD CONSTRAINT "ProjectCommunicationMessage_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectCommunicationMessage" ADD CONSTRAINT "ProjectCommunicationMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectCommunicationHistory" ADD CONSTRAINT "ProjectCommunicationHistory_communicationId_fkey" FOREIGN KEY ("communicationId") REFERENCES "ProjectCommunication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectCommunicationHistory" ADD CONSTRAINT "ProjectCommunicationHistory_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectCommunicationHistory" ADD CONSTRAINT "ProjectCommunicationHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectCommunicationEvidence" ADD CONSTRAINT "ProjectCommunicationEvidence_communicationId_fkey" FOREIGN KEY ("communicationId") REFERENCES "ProjectCommunication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectCommunicationEvidence" ADD CONSTRAINT "ProjectCommunicationEvidence_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "ProjectCommunicationMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectCommunicationEvidence" ADD CONSTRAINT "ProjectCommunicationEvidence_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence"("id") ON DELETE SET NULL ON UPDATE CASCADE;
