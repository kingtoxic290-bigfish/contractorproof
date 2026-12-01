-- Additive project report snapshots (immutable historical reporting records).
CREATE TYPE "ProjectReportScope" AS ENUM ('PROJECT_PERFORMANCE', 'CLIENT_PROGRESS');
CREATE TYPE "ProjectReportSnapshotStatus" AS ENUM ('DRAFT', 'GENERATED', 'SHARED', 'SUPERSEDED');
CREATE TYPE "ProjectReportVisibility" AS ENUM ('INTERNAL', 'SHARED_WITH_CLIENT');

CREATE TABLE "ProjectReportSnapshot" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "scope" "ProjectReportScope" NOT NULL,
  "periodStart" TIMESTAMP(3),
  "periodEnd" TIMESTAMP(3),
  "reportingAsOf" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "title" TEXT,
  "status" "ProjectReportSnapshotStatus" NOT NULL DEFAULT 'DRAFT',
  "visibility" "ProjectReportVisibility" NOT NULL DEFAULT 'INTERNAL',
  "generatedById" TEXT NOT NULL,
  "sharedAt" TIMESTAMP(3),
  "sharedById" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "supersedesId" TEXT,
  "sourceRefs" JSONB NOT NULL,
  "calculated" JSONB NOT NULL,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProjectReportSnapshot_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProjectReportSnapshot_supersedesId_key" ON "ProjectReportSnapshot"("supersedesId");
CREATE INDEX "ProjectReportSnapshot_projectId_createdAt_idx" ON "ProjectReportSnapshot"("projectId","createdAt");
CREATE INDEX "ProjectReportSnapshot_projectId_scope_periodStart_periodEnd_idx" ON "ProjectReportSnapshot"("projectId","scope","periodStart","periodEnd");
CREATE INDEX "ProjectReportSnapshot_visibility_status_idx" ON "ProjectReportSnapshot"("visibility","status");

ALTER TABLE "ProjectReportSnapshot" ADD CONSTRAINT "ProjectReportSnapshot_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectReportSnapshot" ADD CONSTRAINT "ProjectReportSnapshot_generatedById_fkey" FOREIGN KEY ("generatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProjectReportSnapshot" ADD CONSTRAINT "ProjectReportSnapshot_sharedById_fkey" FOREIGN KEY ("sharedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ProjectReportSnapshot" ADD CONSTRAINT "ProjectReportSnapshot_supersedesId_fkey" FOREIGN KEY ("supersedesId") REFERENCES "ProjectReportSnapshot"("id") ON DELETE SET NULL ON UPDATE CASCADE;
