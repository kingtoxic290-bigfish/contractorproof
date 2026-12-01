-- CreateEnum
CREATE TYPE "ProjectExpenseStatus" AS ENUM ('ACTIVE', 'CORRECTED', 'VOID');

-- CreateTable
CREATE TABLE "ProjectExpense" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "boqId" TEXT,
    "boqItemId" TEXT,
    "boqSectionId" TEXT,
    "procurementRequestId" TEXT,
    "procurementPurchaseId" TEXT,
    "expenseDate" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'TZS',
    "category" TEXT NOT NULL,
    "supplierPayee" TEXT,
    "reference" TEXT,
    "evidenceId" TEXT,
    "projectDocumentId" TEXT,
    "status" "ProjectExpenseStatus" NOT NULL DEFAULT 'ACTIVE',
    "correctionOfId" TEXT,
    "correctionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectExpense_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProjectExpense_projectId_idx" ON "ProjectExpense"("projectId");

-- CreateIndex
CREATE INDEX "ProjectExpense_expenseDate_idx" ON "ProjectExpense"("expenseDate");

-- CreateIndex
CREATE INDEX "ProjectExpense_category_idx" ON "ProjectExpense"("category");

-- CreateIndex
CREATE INDEX "ProjectExpense_boqItemId_idx" ON "ProjectExpense"("boqItemId");

-- CreateIndex
CREATE INDEX "ProjectExpense_boqSectionId_idx" ON "ProjectExpense"("boqSectionId");

-- CreateIndex
CREATE INDEX "ProjectExpense_status_idx" ON "ProjectExpense"("status");

-- AddForeignKey
ALTER TABLE "ProjectExpense" ADD CONSTRAINT "ProjectExpense_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectExpense" ADD CONSTRAINT "ProjectExpense_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectExpense" ADD CONSTRAINT "ProjectExpense_boqId_fkey" FOREIGN KEY ("boqId") REFERENCES "Boq"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectExpense" ADD CONSTRAINT "ProjectExpense_boqItemId_fkey" FOREIGN KEY ("boqItemId") REFERENCES "BoqItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectExpense" ADD CONSTRAINT "ProjectExpense_boqSectionId_fkey" FOREIGN KEY ("boqSectionId") REFERENCES "BoqSection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectExpense" ADD CONSTRAINT "ProjectExpense_correctionOfId_fkey" FOREIGN KEY ("correctionOfId") REFERENCES "ProjectExpense"("id") ON DELETE SET NULL ON UPDATE CASCADE;
