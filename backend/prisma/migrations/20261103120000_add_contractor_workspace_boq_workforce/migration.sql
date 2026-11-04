-- CreateEnum
CREATE TYPE "BoqStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUPERSEDED');
CREATE TYPE "BoqRevisionType" AS ENUM ('INITIAL', 'REVISION', 'VARIATION');
CREATE TYPE "BoqApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "WorkerStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED');
CREATE TYPE "TaskStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'BLOCKED', 'CANCELLED');
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'HALF_DAY', 'OVERTIME');
CREATE TYPE "ProcurementRequestStatus" AS ENUM ('DRAFT', 'QUOTED', 'ORDERED', 'DELIVERED', 'CANCELLED');

-- CreateTable
CREATE TABLE "BoqTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT,
    "isReusable" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoqTemplate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Boq" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" "BoqStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "currency" TEXT NOT NULL DEFAULT 'TZS',
    "subtotalMinor" INTEGER NOT NULL DEFAULT 0,
    "vatMinor" INTEGER NOT NULL DEFAULT 0,
    "totalMinor" INTEGER NOT NULL DEFAULT 0,
    "isOfficial" BOOLEAN NOT NULL DEFAULT false,
    "templateId" TEXT,
    "createdById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "supersededById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Boq_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BoqTemplateItem" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "code" TEXT,
    "description" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "quantity" DECIMAL(18,6),
    "rateMinor" INTEGER,
    "section" TEXT,
    "costComponent" TEXT,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BoqTemplateItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BoqItem" (
    "id" TEXT NOT NULL,
    "boqId" TEXT NOT NULL,
    "code" TEXT,
    "section" TEXT,
    "description" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "quantity" DECIMAL(18,6) NOT NULL,
    "rateMinor" INTEGER NOT NULL DEFAULT 0,
    "amountMinor" INTEGER NOT NULL DEFAULT 0,
    "costComponent" TEXT,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoqItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BoqRevision" (
    "id" TEXT NOT NULL,
    "boqId" TEXT NOT NULL,
    "revisionNo" INTEGER NOT NULL,
    "type" "BoqRevisionType" NOT NULL DEFAULT 'REVISION',
    "reason" TEXT,
    "snapshot" JSONB NOT NULL,
    "changedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoqRevision_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BoqApproval" (
    "id" TEXT NOT NULL,
    "boqId" TEXT NOT NULL,
    "approverId" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "status" "BoqApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "comment" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoqApproval_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BoqVariation" (
    "id" TEXT NOT NULL,
    "boqId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "variationNo" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "description" TEXT,
    "status" "VariationStatus" NOT NULL DEFAULT 'OPEN',
    "snapshotBefore" JSONB NOT NULL,
    "snapshotAfter" JSONB NOT NULL,
    "totalDeltaMinor" INTEGER NOT NULL DEFAULT 0,
    "requestedById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoqVariation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Worker" (
    "id" TEXT NOT NULL,
    "contractorId" TEXT NOT NULL,
    "userId" TEXT,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "idNumber" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "role" TEXT,
    "skills" TEXT[],
    "status" "WorkerStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Worker_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WorkerAssignment" (
    "id" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "role" TEXT,
    "responsibilities" TEXT,
    "startDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endDate" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkerAssignment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Attendance" (
    "id" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "status" "AttendanceStatus" NOT NULL DEFAULT 'PRESENT',
    "hoursWorked" DECIMAL(4,2),
    "notes" TEXT,
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WorkTask" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "milestoneId" TEXT,
    "workerId" TEXT,
    "assignedToId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" "TaskStatus" NOT NULL DEFAULT 'PENDING',
    "priority" TEXT,
    "dueDate" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkTask_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProcurementRequest" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "boqId" TEXT,
    "requestedById" TEXT NOT NULL,
    "supplierName" TEXT,
    "supplierContact" TEXT,
    "status" "ProcurementRequestStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "totalMinor" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'TZS',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProcurementRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProcurementRequestItem" (
    "id" TEXT NOT NULL,
    "procurementRequestId" TEXT NOT NULL,
    "boqItemId" TEXT,
    "description" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "quantity" DECIMAL(18,6) NOT NULL,
    "estimatedRateMinor" INTEGER,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProcurementRequestItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProcurementQuotation" (
    "id" TEXT NOT NULL,
    "procurementRequestId" TEXT NOT NULL,
    "supplierName" TEXT NOT NULL,
    "supplierContact" TEXT,
    "quoteReference" TEXT,
    "quotedAmountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'TZS',
    "validUntil" TIMESTAMP(3),
    "notes" TEXT,
    "isSelected" BOOLEAN NOT NULL DEFAULT false,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "receivedById" TEXT,

    CONSTRAINT "ProcurementQuotation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProcurementPurchase" (
    "id" TEXT NOT NULL,
    "procurementRequestId" TEXT NOT NULL,
    "quotationId" TEXT,
    "purchaseReference" TEXT,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'TZS',
    "purchasedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "purchasedById" TEXT,
    "notes" TEXT,

    CONSTRAINT "ProcurementPurchase_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProcurementDelivery" (
    "id" TEXT NOT NULL,
    "procurementRequestId" TEXT NOT NULL,
    "deliveryReference" TEXT,
    "deliveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "receivedById" TEXT,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DELIVERED',

    CONSTRAINT "ProcurementDelivery_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Document" (
    "id" TEXT NOT NULL,
    "projectId" TEXT,
    "boqId" TEXT,
    "contractorId" TEXT,
    "uploadedById" TEXT,
    "fileName" TEXT NOT NULL,
    "fileType" TEXT,
    "mimeType" TEXT,
    "fileSize" INTEGER,
    "fileUrl" TEXT,
    "storageKey" TEXT,
    "sha256" TEXT,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE INDEX "BoqTemplate_createdById_idx" ON "BoqTemplate"("createdById");
CREATE INDEX "Boq_projectId_idx" ON "Boq"("projectId");
CREATE INDEX "Boq_status_idx" ON "Boq"("status");
CREATE INDEX "Boq_isOfficial_idx" ON "Boq"("isOfficial");
CREATE INDEX "BoqTemplateItem_templateId_idx" ON "BoqTemplateItem"("templateId");
CREATE INDEX "BoqItem_boqId_idx" ON "BoqItem"("boqId");
CREATE UNIQUE INDEX "BoqRevision_boqId_revisionNo_key" ON "BoqRevision"("boqId", "revisionNo");
CREATE INDEX "BoqRevision_boqId_idx" ON "BoqRevision"("boqId");
CREATE UNIQUE INDEX "BoqApproval_boqId_approverId_key" ON "BoqApproval"("boqId", "approverId");
CREATE INDEX "BoqApproval_boqId_idx" ON "BoqApproval"("boqId");
CREATE INDEX "BoqApproval_approverId_idx" ON "BoqApproval"("approverId");
CREATE UNIQUE INDEX "BoqVariation_projectId_variationNo_key" ON "BoqVariation"("projectId", "variationNo");
CREATE INDEX "BoqVariation_boqId_idx" ON "BoqVariation"("boqId");
CREATE INDEX "BoqVariation_projectId_idx" ON "BoqVariation"("projectId");
CREATE UNIQUE INDEX "Worker_userId_key" ON "Worker"("userId");
CREATE INDEX "Worker_contractorId_idx" ON "Worker"("contractorId");
CREATE INDEX "Worker_status_idx" ON "Worker"("status");
CREATE INDEX "WorkerAssignment_workerId_idx" ON "WorkerAssignment"("workerId");
CREATE INDEX "WorkerAssignment_projectId_idx" ON "WorkerAssignment"("projectId");
CREATE UNIQUE INDEX "WorkerAssignment_workerId_projectId_isActive_key" ON "WorkerAssignment"("workerId", "projectId", "isActive");
CREATE UNIQUE INDEX "Attendance_workerId_projectId_date_key" ON "Attendance"("workerId", "projectId", "date");
CREATE INDEX "Attendance_projectId_date_idx" ON "Attendance"("projectId", "date");
CREATE INDEX "Attendance_workerId_idx" ON "Attendance"("workerId");
CREATE INDEX "WorkTask_projectId_idx" ON "WorkTask"("projectId");
CREATE INDEX "WorkTask_workerId_idx" ON "WorkTask"("workerId");
CREATE INDEX "WorkTask_status_idx" ON "WorkTask"("status");
CREATE INDEX "ProcurementRequest_projectId_idx" ON "ProcurementRequest"("projectId");
CREATE INDEX "ProcurementRequest_status_idx" ON "ProcurementRequest"("status");
CREATE INDEX "ProcurementRequestItem_procurementRequestId_idx" ON "ProcurementRequestItem"("procurementRequestId");
CREATE INDEX "ProcurementQuotation_procurementRequestId_idx" ON "ProcurementQuotation"("procurementRequestId");
CREATE INDEX "ProcurementPurchase_procurementRequestId_idx" ON "ProcurementPurchase"("procurementRequestId");
CREATE INDEX "ProcurementDelivery_procurementRequestId_idx" ON "ProcurementDelivery"("procurementRequestId");
CREATE INDEX "Document_projectId_idx" ON "Document"("projectId");
CREATE INDEX "Document_boqId_idx" ON "Document"("boqId");
CREATE INDEX "Document_contractorId_idx" ON "Document"("contractorId");

-- FKs
ALTER TABLE "BoqTemplate" ADD CONSTRAINT "BoqTemplate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Boq" ADD CONSTRAINT "Boq_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Boq" ADD CONSTRAINT "Boq_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "BoqTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Boq" ADD CONSTRAINT "Boq_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BoqTemplateItem" ADD CONSTRAINT "BoqTemplateItem_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "BoqTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BoqItem" ADD CONSTRAINT "BoqItem_boqId_fkey" FOREIGN KEY ("boqId") REFERENCES "Boq"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BoqRevision" ADD CONSTRAINT "BoqRevision_boqId_fkey" FOREIGN KEY ("boqId") REFERENCES "Boq"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BoqRevision" ADD CONSTRAINT "BoqRevision_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BoqApproval" ADD CONSTRAINT "BoqApproval_boqId_fkey" FOREIGN KEY ("boqId") REFERENCES "Boq"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BoqApproval" ADD CONSTRAINT "BoqApproval_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BoqVariation" ADD CONSTRAINT "BoqVariation_boqId_fkey" FOREIGN KEY ("boqId") REFERENCES "Boq"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BoqVariation" ADD CONSTRAINT "BoqVariation_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BoqVariation" ADD CONSTRAINT "BoqVariation_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BoqVariation" ADD CONSTRAINT "BoqVariation_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Worker" ADD CONSTRAINT "Worker_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "Contractor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Worker" ADD CONSTRAINT "Worker_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WorkerAssignment" ADD CONSTRAINT "WorkerAssignment_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "Worker"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkerAssignment" ADD CONSTRAINT "WorkerAssignment_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "Worker"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WorkTask" ADD CONSTRAINT "WorkTask_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkTask" ADD CONSTRAINT "WorkTask_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "Milestone"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WorkTask" ADD CONSTRAINT "WorkTask_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "Worker"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WorkTask" ADD CONSTRAINT "WorkTask_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ProcurementRequest" ADD CONSTRAINT "ProcurementRequest_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProcurementRequest" ADD CONSTRAINT "ProcurementRequest_boqId_fkey" FOREIGN KEY ("boqId") REFERENCES "Boq"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ProcurementRequest" ADD CONSTRAINT "ProcurementRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProcurementRequestItem" ADD CONSTRAINT "ProcurementRequestItem_procurementRequestId_fkey" FOREIGN KEY ("procurementRequestId") REFERENCES "ProcurementRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProcurementRequestItem" ADD CONSTRAINT "ProcurementRequestItem_boqItemId_fkey" FOREIGN KEY ("boqItemId") REFERENCES "BoqItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ProcurementQuotation" ADD CONSTRAINT "ProcurementQuotation_procurementRequestId_fkey" FOREIGN KEY ("procurementRequestId") REFERENCES "ProcurementRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProcurementQuotation" ADD CONSTRAINT "ProcurementQuotation_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ProcurementPurchase" ADD CONSTRAINT "ProcurementPurchase_procurementRequestId_fkey" FOREIGN KEY ("procurementRequestId") REFERENCES "ProcurementRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProcurementPurchase" ADD CONSTRAINT "ProcurementPurchase_purchasedById_fkey" FOREIGN KEY ("purchasedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ProcurementDelivery" ADD CONSTRAINT "ProcurementDelivery_procurementRequestId_fkey" FOREIGN KEY ("procurementRequestId") REFERENCES "ProcurementRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProcurementDelivery" ADD CONSTRAINT "ProcurementDelivery_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Document" ADD CONSTRAINT "Document_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Document" ADD CONSTRAINT "Document_boqId_fkey" FOREIGN KEY ("boqId") REFERENCES "Boq"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Document" ADD CONSTRAINT "Document_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "Contractor"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Document" ADD CONSTRAINT "Document_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
