-- CreateEnum
CREATE TYPE "BoqItemType" AS ENUM ('MEASURED', 'PRELIMINARY', 'PROVISIONAL_SUM', 'PRIME_COST', 'CONTINGENCY', 'ADJUSTMENT');
CREATE TYPE "BoqAdjustmentType" AS ENUM ('TAX', 'DISCOUNT', 'ADDITION', 'OTHER');

-- AlterTable
ALTER TABLE "Boq" ADD COLUMN "reference" TEXT,
ADD COLUMN "preparedBy" TEXT,
ADD COLUMN "assumptions" TEXT,
ADD COLUMN "exclusions" TEXT,
ADD COLUMN "notes" TEXT,
ADD COLUMN "preliminariesMinor" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "provisionalSumsMinor" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "primeCostMinor" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "contingencyMinor" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "adjustmentsMinor" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "BoqSection" (
    "id" TEXT NOT NULL,
    "boqId" TEXT NOT NULL,
    "sectionNumber" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "subtotalMinor" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoqSection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoqAdjustment" (
    "id" TEXT NOT NULL,
    "boqId" TEXT NOT NULL,
    "type" "BoqAdjustmentType" NOT NULL DEFAULT 'OTHER',
    "description" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL DEFAULT 0,
    "isPercentage" BOOLEAN NOT NULL DEFAULT false,
    "percentage" DECIMAL(9,4),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoqAdjustment_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "BoqItem" ADD COLUMN "sectionId" TEXT,
ADD COLUMN "itemNumber" TEXT,
ADD COLUMN "itemType" "BoqItemType" NOT NULL DEFAULT 'MEASURED';

-- CreateIndex
CREATE INDEX "BoqSection_boqId_idx" ON "BoqSection"("boqId");
CREATE INDEX "BoqAdjustment_boqId_idx" ON "BoqAdjustment"("boqId");
CREATE INDEX "BoqItem_sectionId_idx" ON "BoqItem"("sectionId");

-- AddForeignKey
ALTER TABLE "BoqSection" ADD CONSTRAINT "BoqSection_boqId_fkey" FOREIGN KEY ("boqId") REFERENCES "Boq"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BoqAdjustment" ADD CONSTRAINT "BoqAdjustment_boqId_fkey" FOREIGN KEY ("boqId") REFERENCES "Boq"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BoqItem" ADD CONSTRAINT "BoqItem_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "BoqSection"("id") ON DELETE SET NULL ON UPDATE CASCADE;
